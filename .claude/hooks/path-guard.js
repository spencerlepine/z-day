#!/usr/bin/env node
// PreToolUse hook on Bash/Edit/Write/NotebookEdit: keeps agents inside their lanes.
// - The main checkout belongs to the orchestrator (and the human). Sub-agents work in their task
//   worktree under worktreesDir(), which sits outside the repo, and may not write files inside the
//   main checkout. The watchdog's carve-outs: AGENT-TASKS.md, the event log, and agent prompts.
// - Stage agents start with their shell in the main checkout (no Agent-tool isolation), so a bare
//   `git commit` or `npm install` there would land on main. Those are refused until the command
//   targets the worktree (`git -C <wt>`, `npm --prefix <wt>`, or `cd <wt>` first).
// - Sub-agents never edit the orchestrator's task files.
const fs = require("fs");
const path = require("path");
const { readStdinJson, projectDir, worktreesDir, STAGE_TYPES } = require("./lib");

// Only pipeline agents are confined to worktrees. Other sub-agents (a fork or general-purpose agent in an
// ordinary session, Explore) keep normal access, apart from the orchestrator's task files.
const CONFINED = new Set([...STAGE_TYPES, "sub-sub-agent-ci", "sub-sub-agent-qa-tester"]);

const input = readStdinJson();
const tool = input.tool_input || {};

// realpath of p, or of its nearest existing ancestor joined with the rest (for files not created yet).
function real(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(cur), ...rest);
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) return path.resolve(p);
      rest.unshift(path.basename(cur));
      cur = parent;
    }
  }
}
const within = (p, dir) => p === dir || p.startsWith(dir + path.sep);

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
    })
  );
  process.exit(0);
}

// git/npm subcommands that change a checkout. Read-only ones (status, log, diff, show, ls) stay allowed.
const GIT_WRITE = /\bgit\s+(?!-C\b)(add|commit|reset|checkout|switch|restore|rebase|merge|cherry-pick|revert|stash|clean|rm|mv|push|pull|am|apply|tag|branch\s+-[dDmM]|worktree)\b/;
const NPM_WRITE = /\bnpm\s+(?!.*--prefix\b)(install|i|ci|uninstall|update|run|test|exec)\b/;

try {
  if (!input.agent_id) process.exit(0); // the orchestrator (main session) owns main

  const root = real(projectDir());
  const wts = real(worktreesDir());
  const cwd = real(input.cwd || process.cwd());
  const raw = tool.file_path || tool.notebook_path;
  const file = raw ? real(path.isAbsolute(raw) ? raw : path.join(cwd, raw)) : null;
  const watchdog = input.agent_type === "sub-agent-watchdog";
  const memory = path.join(root, ".claude", "memory");

  if (file && /\/\.claude\/memory\/(TASK-LEDGER|AGENT-TASKS|HUMAN-TASKS)\.md$/.test(file)) {
    if (!(watchdog && file === path.join(memory, "AGENT-TASKS.md"))) {
      deny("The orchestrator owns .claude/memory/*.md. Put what you need recorded in your final report instead.");
    }
  }

  if (!watchdog && !CONFINED.has(input.agent_type)) process.exit(0);

  if (file && within(file, root)) {
    const watchdogOk =
      watchdog &&
      (file === path.join(memory, "AGENT-TASKS.md") ||
        file === path.join(memory, "agent-events.log") ||
        (within(file, path.join(root, ".claude", "agents")) && path.basename(file) !== "sub-agent-watchdog.md"));
    if (!watchdogOk) {
      deny(
        `${raw} is in the main checkout (${root}), which only the orchestrator changes. ` +
          `Work in your task worktree under ${wts}/ — the same relative path there.`
      );
    }
  }

  if (input.tool_name === "Bash" && !watchdog && within(cwd, root)) {
    const cmd = String(tool.command || "");
    const targetsWorktree = cmd.includes(wts + "/") || cmd.includes(worktreesDir() + "/");
    if (!targetsWorktree && (GIT_WRITE.test(cmd) || NPM_WRITE.test(cmd))) {
      deny(
        `Your shell is in the main checkout (${cwd}), so this would change main. Target your worktree: ` +
          "`git -C <worktree> ...`, `npm --prefix <worktree> ...`, or `cd <worktree>` first."
      );
    }
  }
} catch {
  // A guard bug must never block the pipeline.
}
process.exit(0);
