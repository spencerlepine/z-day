#!/usr/bin/env node
// SessionStart hook: when the main session runs as the orchestrator, adds a "pipeline health"
// report to its context: the session id, task-board lines whose agents died with an earlier
// session, finished results nobody merged, leftover worktrees, and git trouble on main.
// The orchestrator's Recovery playbook says what to do with each finding.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { readStdinJson, readJsonl, eventsLog, projectDir, LIMITS } = require("./lib");

const input = readStdinJson();
if (input.agent_type !== "orchestrator") process.exit(0);

const root = projectDir();
const git = (...args) => {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

const out = [];
try {
  out.push(`Session id: ${input.session_id} (source: ${input.source || "startup"}). Worker cap: ${LIMITS.maxWorkers}.`);

  // Git health on main.
  const gitDir = git("rev-parse", "--git-dir");
  const abs = gitDir && path.resolve(root, gitDir);
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch && branch !== "main") out.push(`! Main checkout is on "${branch}", not main.`);
  if (abs) {
    for (const [f, what] of [
      ["rebase-merge", "a rebase"],
      ["rebase-apply", "a rebase"],
      ["MERGE_HEAD", "a merge"],
      ["CHERRY_PICK_HEAD", "a cherry-pick"],
    ]) {
      if (fs.existsSync(path.join(abs, f))) out.push(`! Main checkout is in the middle of ${what}.`);
    }
    const lock = path.join(abs, "index.lock");
    if (fs.existsSync(lock)) {
      const mins = Math.round((Date.now() - fs.statSync(lock).mtimeMs) / 60000);
      out.push(`! .git/index.lock exists (${mins} min old).`);
    }
  }
  const dirty = git("status", "--porcelain", "--untracked-files=no");
  if (dirty) out.push(`Uncommitted tracked changes on main (likely the human's; never stash, reset, or commit them): ${dirty.split("\n").length} file(s).`);

  // Task board vs. event log.
  let board = "";
  try {
    board = fs.readFileSync(path.join(root, ".claude", "memory", "AGENT-TASKS.md"), "utf8");
  } catch {}
  const events = readJsonl(eventsLog());
  const branches = new Set((git("branch", "--format=%(refname:short)") || "").split("\n").filter(Boolean));
  const lines = board.split("\n").filter((l) => /^- \[[A-Z-]+\]/.test(l));
  // Every board line keeps its task branch (branch:, or salvage: after a watchdog reset) and worktree alive.
  const referenced = new Set();
  for (const line of lines) for (const m of line.matchAll(/(?:branch|salvage): (\S+)/g)) referenced.add(m[1]);
  const active = lines.filter((l) => /^- \[(IN-PROGRESS|QUEUED|WAITING)\]/.test(l));
  for (const line of active) {
    const name = (line.match(/^- \[[A-Z-]+\] (.*?) —/) || [])[1] || line.slice(0, 60);
    const id = (line.match(/\(([a-f0-9]{8,})\)/) || [])[1];
    const br = (line.match(/branch: (\S+)/) || [])[1];
    if (!id) {
      if (/^- \[IN-PROGRESS\]/.test(line))
        out.push(`- "${name}": ORPHANED, no agent id was recorded (the session died around the spawn); restart its stage in its worktree.`);
      continue;
    }
    const mine = events.filter((e) => e.agent_id === id && (e.event === "start" || e.event === "stop"));
    const last = mine[mine.length - 1];
    const b = br && branches.has(br) ? br : null;
    const ahead = b ? git("rev-list", "--count", `main..${b}`) : null;
    const work = b ? `branch ${b} has ${ahead} commit(s) not on main` : `branch ${br || "?"} is missing`;
    if (!last) out.push(`- "${name}" (${id}): no events logged; ${work}.`);
    else if (last.session_id !== input.session_id && last.event === "start")
      out.push(`- "${name}" (${id}): ORPHANED, its agent died with an earlier session; ${work}.`);
    else if (last.event === "stop" && last.session_id !== input.session_id)
      out.push(`- "${name}" (${id}): finished in an earlier session with ${last.status}, not acted on; ${work}.`);
  }

  // Worktrees no task-board line accounts for.
  const wt = (git("worktree", "list", "--porcelain") || "").split("\n\n").filter(Boolean);
  for (const block of wt) {
    const p = (block.match(/^worktree (.*)$/m) || [])[1];
    const br = ((block.match(/^branch refs\/heads\/(.*)$/m) || [])[1]) || "(detached)";
    if (!p || real(p) === real(root)) continue;
    if (referenced.has(br)) continue;
    const merged = git("merge-base", "--is-ancestor", br, "main") !== null;
    out.push(`- Leftover worktree ${p} [${br}]${merged ? " (already merged: safe to remove)" : ` (${git("rev-list", "--count", `main..${br}`) || "?"} unmerged commit(s))`}.`);
  }

  // task/* branches with unmerged work but no worktree and no task line (e.g. after a crash).
  const withWorktree = new Set(wt.map((b) => (b.match(/^branch refs\/heads\/(.*)$/m) || [])[1]).filter(Boolean));
  for (const br of branches) {
    if (!br.startsWith("task/") || referenced.has(br) || withWorktree.has(br)) continue;
    const ahead = git("rev-list", "--count", `main..${br}`);
    if (ahead && ahead !== "0") out.push(`- Leftover branch ${br} (${ahead} unmerged commit(s), no worktree): ${git("log", "-1", "--format=%s", br)}`);
  }

  // Disk space: each worktree is a full checkout plus its own node_modules/.
  const df = (() => {
    try {
      return execFileSync("df", ["-k", root], { encoding: "utf8", timeout: 5000 });
    } catch {
      return "";
    }
  })();
  const freeGb = Math.round((Number((df.split("\n")[1] || "").split(/\s+/)[3]) || 0) / 1048576);
  if (freeGb && freeGb < LIMITS.minFreeGb * 2)
    out.push(`! Only ${freeGb} GB free disk. Don't create new worktrees below ${LIMITS.minFreeGb} GB.`);
} catch (err) {
  out.push(`(health check failed: ${err.message})`);
}

const findings = out.length - 1;
const text =
  "Pipeline health report (SessionStart hook):\n" +
  out.join("\n") +
  (findings ? "\nResolve these with the Recovery playbook before starting new work." : "\nNo problems found.");
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }));
process.exit(0);
