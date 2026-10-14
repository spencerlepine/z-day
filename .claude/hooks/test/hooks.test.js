// Tests for the pipeline hooks. Run: node --test .claude/hooks/test/
// Each test builds a throwaway project dir (.claude/memory/ + event log + transcripts) and pipes hook input on stdin.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const HOOKS = path.resolve(__dirname, "..");
const WT_ROOT = path.join(os.tmpdir(), "zday-hooks-test-worktrees"); // stands in for <projectDir>/../z-day-worktrees
const { classify } = require("../lib");

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hooks-test-"));
  fs.mkdirSync(path.join(dir, ".claude", "memory"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".claude", "memory", "agent-events.log"), "");
  return dir;
}
function log(dir, events) {
  fs.appendFileSync(path.join(dir, ".claude", "memory", "agent-events.log"), events.map((e) => JSON.stringify(e) + "\n").join(""));
}
function events(dir) {
  return fs.readFileSync(path.join(dir, ".claude", "memory", "agent-events.log"), "utf8").split("\n").filter(Boolean).map(JSON.parse);
}
function run(hook, dir, input, env = {}) {
  const r = spawnSync("node", [path.join(HOOKS, hook)], {
    input: JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, ZDAY_WORKTREES_DIR: WT_ROOT, ...env },
    encoding: "utf8",
  });
  assert.strictEqual(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
function transcript(dir, name, ageMin = 0) {
  const f = path.join(dir, `${name}.jsonl`);
  fs.writeFileSync(f, "{}\n");
  const t = (Date.now() - ageMin * 60000) / 1000;
  fs.utimesSync(f, t, t);
  return f;
}
const start = (dir, id, type, min = 1, tAge = 0, session = "S") => ({
  ts: ago(min),
  event: "start",
  session_id: session,
  agent_id: id,
  agent_type: type,
  transcript: transcript(dir, id, tAge),
});
const spawn = (type, extra = {}) => ({
  session_id: "S",
  hook_event_name: "PreToolUse",
  tool_name: "Agent",
  tool_input: { subagent_type: type, run_in_background: true, prompt: `Worktree: ${WT_ROOT}/crossbow`, description: "d" },
  ...extra,
});
const denied = (out) => !!out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision === "deny";

// ---- classify ----

test("classify: status token on the first matching line wins", () => {
  assert.strictEqual(classify("Task: x\nBranch: b\nNotes: CI was BLOCKED once, fixed"), "DONE");
  assert.strictEqual(classify("```\nTask: x\nChecks: tests ✅\n```"), "DONE");
  assert.strictEqual(classify("BLOCKED: environment\nBranch: b"), "BLOCKED");
  assert.strictEqual(classify("SIGN-OFF\n\nTask: x"), "SIGN-OFF");
  assert.strictEqual(classify("I need a decision.\n\nQUESTION: which map size?\n1. a\n2. b"), "QUESTION");
  assert.strictEqual(classify("**BLOCKED: code**\n..."), "BLOCKED");
  assert.strictEqual(classify("PASS (QA not implemented yet)"), "PASS");
  assert.strictEqual(classify("RESOLVED\nTask: crossbow"), "DONE");
  assert.strictEqual(classify("All done, it works."), "UNKNOWN");
  assert.strictEqual(classify("The CI agent returned BLOCKED because..."), "BLOCKED"); // loose fallback
  assert.strictEqual(classify("The CI agent is still running, so I don't have a SIGN-OFF yet."), "UNKNOWN");
  assert.strictEqual(classify(""), "UNKNOWN");
});

// ---- agent-guard ----

test("guard: allows workers under the cap and logs a reserve", () => {
  const dir = project();
  log(dir, [start(dir, "a1", "sub-agent-developer"), start(dir, "a2", "sub-agent-artist")]);
  assert.ok(!denied(run("agent-guard.js", dir, spawn("sub-agent-developer"))));
  assert.strictEqual(events(dir).filter((e) => e.event === "reserve").length, 1);
});

test("guard: denies a 4th worker at the default cap of 3", () => {
  const dir = project();
  log(dir, [start(dir, "a1", "sub-agent-developer"), start(dir, "a2", "sub-agent-developer"), start(dir, "a3", "sub-agent-sound-design")]);
  const out = run("agent-guard.js", dir, spawn("sub-agent-developer"));
  assert.ok(denied(out));
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /At capacity: 3\/3/);
});

test("guard: cap is configurable with ZDAY_MAX_WORKERS", () => {
  const dir = project();
  log(dir, [start(dir, "a1", "sub-agent-developer")]);
  assert.ok(denied(run("agent-guard.js", dir, spawn("sub-agent-developer"), { ZDAY_MAX_WORKERS: "1" })));
});

test("guard: stopped, stale, and other-session agents free their slot", () => {
  const dir = project();
  log(dir, [
    start(dir, "a1", "sub-agent-developer"),
    { ts: ago(0), event: "stop", session_id: "S", agent_id: "a1", status: "DONE" },
    start(dir, "a2", "sub-agent-developer", 120, 60), // transcript silent for 60 min: presumed dead
    start(dir, "a3", "sub-agent-developer", 1, 0, "OLD"), // earlier session
    start(dir, "a4", "sub-agent-developer"),
    start(dir, "a5", "sub-agent-developer"),
  ]);
  assert.ok(!denied(run("agent-guard.js", dir, spawn("sub-agent-developer"))));
});

test("guard: parallel spawns in one message can't overshoot the cap", () => {
  const dir = project();
  log(dir, [start(dir, "a1", "sub-agent-developer")]);
  const results = [1, 2, 3, 4].map(() => run("agent-guard.js", dir, spawn("sub-agent-developer")));
  assert.deepStrictEqual(results.map(denied), [false, false, true, true]);
});

test("guard: concurrent hook processes are serialized by the lock", async () => {
  const dir = project();
  const { spawn: sp } = require("child_process");
  const once = () =>
    new Promise((resolve) => {
      const p = sp("node", [path.join(HOOKS, "agent-guard.js")], { env: { ...process.env, CLAUDE_PROJECT_DIR: dir, ZDAY_WORKTREES_DIR: WT_ROOT } });
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("close", () => resolve(out));
      p.stdin.end(JSON.stringify(spawn("sub-agent-developer")));
    });
  const outs = await Promise.all([once(), once(), once(), once(), once(), once()]);
  assert.strictEqual(outs.filter((o) => o.includes('"deny"')).length, 3);
  assert.ok(!fs.existsSync(path.join(dir, ".claude", "memory", "agent-events.log.lock")));
});

test("guard: non-worker agents (CI, Explore) don't count and aren't capped", () => {
  const dir = project();
  log(dir, [start(dir, "a1", "sub-agent-developer"), start(dir, "a2", "sub-agent-developer"), start(dir, "a3", "sub-agent-developer")]);
  assert.ok(!denied(run("agent-guard.js", dir, spawn("sub-sub-agent-ci", { tool_input: { subagent_type: "sub-sub-agent-ci" } }))));
});

test("guard: stage agents run in the task worktree: no isolation, worktree named in the prompt", () => {
  const dir = project();
  for (const type of ["sub-agent-developer", "sub-agent-artist", "sub-agent-sound-design", "sub-agent-merge-conflict-resolver"]) {
    const iso = run("agent-guard.js", dir, spawn(type, { tool_input: { ...spawn(type).tool_input, isolation: "worktree" } }));
    assert.ok(denied(iso), type);
    assert.match(iso.hookSpecificOutput.permissionDecisionReason, /isolation/);
    const bare = run("agent-guard.js", dir, spawn(type, { tool_input: { subagent_type: type, prompt: "add a crossbow" } }));
    assert.ok(denied(bare), type);
    assert.match(bare.hookSpecificOutput.permissionDecisionReason, /task worktree/);
  }
  // general-purpose workers and non-workers aren't stages
  assert.ok(!denied(run("agent-guard.js", dir, spawn("Explore", { tool_input: { subagent_type: "Explore", prompt: "find" } }))));
});

test("guard: sub-agents may spawn only Explore, CI, QA", () => {
  const dir = project();
  const nested = (type, bg = false) =>
    spawn(type, { agent_id: "dev1", agent_type: "sub-agent-developer", tool_input: { subagent_type: type, run_in_background: bg } });
  assert.ok(!denied(run("agent-guard.js", dir, nested("sub-sub-agent-ci"))));
  assert.ok(!denied(run("agent-guard.js", dir, nested("Explore"))));
  assert.ok(!denied(run("agent-guard.js", dir, nested("sub-sub-agent-qa-tester"))));
  assert.ok(denied(run("agent-guard.js", dir, nested("sub-agent-developer"))));
  assert.ok(denied(run("agent-guard.js", dir, nested("general-purpose"))));
  assert.ok(denied(run("agent-guard.js", dir, { ...nested("x"), tool_input: { run_in_background: false } }))); // defaults to general-purpose
  const bg = run("agent-guard.js", dir, nested("sub-sub-agent-ci", true));
  assert.ok(denied(bg));
  assert.match(bg.hookSpecificOutput.permissionDecisionReason, /run_in_background: false/);
  assert.ok(denied(run("agent-guard.js", dir, { ...nested("sub-sub-agent-ci"), tool_input: { subagent_type: "sub-sub-agent-ci" } }))); // unset = background
});

test("guard: never blocks on a corrupt log", () => {
  const dir = project();
  fs.writeFileSync(path.join(dir, ".claude", "memory", "agent-events.log"), "not json\n{oops\n");
  assert.ok(!denied(run("agent-guard.js", dir, spawn("sub-agent-developer"))));
});

// ---- stop guard ----

function mainTranscript(dir, calls) {
  const f = path.join(dir, "main.jsonl");
  fs.writeFileSync(
    f,
    calls.map(([min, name, input]) => JSON.stringify({ type: "assistant", timestamp: ago(min), message: { content: [{ type: "tool_use", name, input }] } })).join("\n") + "\n"
  );
  return f;
}
const stop = (id, status, min, type = "sub-agent-developer") => ({
  ts: ago(min),
  event: "stop",
  session_id: "S",
  agent_id: id,
  agent_type: type,
  depth: 1,
  status,
  summary: `${status}: something`,
});
const stopInput = (dir, t) => ({ session_id: "S", hook_event_name: "Stop", transcript_path: t, stop_hook_active: false });

test("stop guard: blocks on an unanswered QUESTION even if another agent was spawned after it", () => {
  const dir = project();
  log(dir, [stop("q1", "QUESTION", 5)]);
  const t = mainTranscript(dir, [[2, "Agent", { subagent_type: "sub-agent-developer", prompt: "other task" }]]);
  const out = run("orchestrator-stop-guard.js", dir, stopInput(dir, t));
  assert.strictEqual(out.decision, "block");
  assert.match(out.reason, /q1/);
});

test("stop guard: SendMessage to the agent, AskUserQuestion, or a HUMAN-TASKS entry clears it", () => {
  for (const handled of [
    (dir) => mainTranscript(dir, [[2, "SendMessage", { to: "q1", message: "answer" }]]),
    (dir) => mainTranscript(dir, [[2, "AskUserQuestion", { questions: [] }]]),
    (dir) => {
      fs.writeFileSync(path.join(dir, ".claude", "memory", "HUMAN-TASKS.md"), "- [QUESTION] map size (agent q1)\n");
      return mainTranscript(dir, []);
    },
  ]) {
    const dir = project();
    log(dir, [stop("q1", "QUESTION", 5)]);
    assert.strictEqual(run("orchestrator-stop-guard.js", dir, stopInput(dir, handled(dir))), null);
  }
});

test("stop guard: blocks on a DONE merge request that was never merged", () => {
  const dir = project();
  log(dir, [stop("d1", "DONE", 5)]);
  const edit = { file_path: "AGENT-TASKS.md", old_string: "- [IN-PROGRESS] crossbow — agent: sub-agent-developer (d1)", new_string: "- [READY] crossbow" };
  const t = mainTranscript(dir, [[10, "Edit", edit]]); // before the stop: doesn't count
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, stopInput(dir, t)).decision, "block");
  const t2 = mainTranscript(dir, [[1, "Edit", edit]]);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, stopInput(dir, t2)), null);
});

test("stop guard: ignores CI results, other sessions, nested agents, and a second stop", () => {
  const dir = project();
  log(dir, [
    stop("c1", "BLOCKED", 5, "sub-sub-agent-ci"),
    { ...stop("o1", "QUESTION", 5), session_id: "OTHER" },
    { ...stop("n1", "BLOCKED", 5), depth: 2 },
  ]);
  const t = mainTranscript(dir, []);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, stopInput(dir, t)), null);
  log(dir, [stop("q1", "QUESTION", 5)]);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, { ...stopInput(dir, t), stop_hook_active: true }), null);
});

// ---- session-start ----

function repo() {
  const dir = project();
  const g = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  g("init", "-q", "-b", "main");
  g("config", "user.email", "t@t");
  g("config", "user.name", "t");
  fs.writeFileSync(path.join(dir, "f.txt"), "1");
  g("add", "f.txt");
  g("commit", "-q", "-m", "init");
  return { dir, g };
}

test("session-start: silent for non-orchestrator sessions", () => {
  const { dir } = repo();
  assert.strictEqual(run("session-start.js", dir, { session_id: "S", hook_event_name: "SessionStart" }), null);
});

test("session-start: reports orphaned tasks, unmerged results, leftover worktrees, and git trouble", () => {
  const { dir, g } = repo();
  g("branch", "task/map-loader");
  g("worktree", "add", "-q", path.join(dir, "wt-left"), "-b", "task/left-over");
  fs.writeFileSync(path.join(dir, "wt-left", "g.txt"), "x");
  execFileSync("git", ["-C", path.join(dir, "wt-left"), "add", "g.txt"]);
  execFileSync("git", ["-C", path.join(dir, "wt-left"), "commit", "-q", "-m", "w"]);
  fs.writeFileSync(
    path.join(dir, ".claude", "memory", "AGENT-TASKS.md"),
    [
      "- [IN-PROGRESS] map-loader — stage: developer (1/1) — agent: sub-agent-developer (aaaaaaaa11) — branch: task/map-loader — since: x — done when: y",
      "- [IN-PROGRESS] dialog-box — stage: artist (1/2) — agent: sub-agent-artist (cccccccc33) — branch: task/dialog-box — since: x — done when: y",
      "- [TODO] battle — done when: z",
    ].join("\n")
  );
  log(dir, [
    { ...start(dir, "aaaaaaaa11", "sub-agent-developer"), session_id: "OLD" },
    { ...stop("cccccccc33", "DONE", 30), session_id: "OLD" },
  ]);
  fs.writeFileSync(path.join(dir, ".git", "index.lock"), "");
  fs.writeFileSync(path.join(dir, "f.txt"), "human edit");
  const out = run("session-start.js", dir, { session_id: "NEW", agent_type: "orchestrator", source: "startup" });
  const text = out.hookSpecificOutput.additionalContext;
  assert.match(text, /Session id: NEW/);
  assert.match(text, /"map-loader" \(aaaaaaaa11\): ORPHANED.*0 commit/);
  assert.match(text, /"dialog-box" \(cccccccc33\): finished in an earlier session with DONE.*branch task\/dialog-box is missing/);
  assert.match(text, /Leftover worktree .*wt-left \[task\/left-over\] \(1 unmerged/);
  assert.match(text, /index\.lock/);
  assert.match(text, /Uncommitted tracked changes on main/);
});

test("session-start: clean repo reports no problems", () => {
  const { dir } = repo();
  const out = run("session-start.js", dir, { session_id: "NEW", agent_type: "orchestrator" }, { ZDAY_MIN_FREE_GB: "0" });
  assert.match(out.hookSpecificOutput.additionalContext, /No problems found/);
});

// ---- path guard ----

function pathCase(dir, extra) {
  return run("path-guard.js", dir, { session_id: "S", hook_event_name: "PreToolUse", ...extra });
}

test("path guard: the orchestrator and ordinary sub-agents aren't confined", () => {
  const dir = project();
  assert.ok(!denied(pathCase(dir, { cwd: dir, tool_name: "Write", tool_input: { file_path: path.join(dir, "src/x.ts") } })));
  assert.ok(!denied(pathCase(dir, { cwd: dir, tool_name: "Bash", tool_input: { command: "git merge --ff-only task/x" } })));
  const fork = { agent_id: "f1", agent_type: "general-purpose", cwd: dir };
  assert.ok(!denied(pathCase(dir, { ...fork, tool_name: "Edit", tool_input: { file_path: path.join(dir, ".claude/agents/x.md") } })));
  assert.ok(!denied(pathCase(dir, { ...fork, tool_name: "Bash", tool_input: { command: "git commit -m x" } })));
});

test("path guard: pipeline agents may not write files in the main checkout", () => {
  const dir = project();
  const wt = path.join(WT_ROOT, "crossbow");
  for (const type of ["sub-agent-developer", "sub-agent-artist", "sub-agent-sound-design", "sub-agent-merge-conflict-resolver", "sub-sub-agent-ci"]) {
    const a = { agent_id: "d1", agent_type: type, cwd: dir };
    const out = pathCase(dir, { ...a, tool_name: "Edit", tool_input: { file_path: path.join(dir, "src/index.ts") } });
    assert.ok(denied(out), type);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /main checkout/);
    assert.ok(denied(pathCase(dir, { ...a, tool_name: "Write", tool_input: { file_path: "src/new.ts" } })), type); // relative to cwd = main
    assert.ok(!denied(pathCase(dir, { ...a, tool_name: "Write", tool_input: { file_path: path.join(wt, "src/new.ts") } })), type);
    assert.ok(!denied(pathCase(dir, { ...a, tool_name: "Write", tool_input: { file_path: "/tmp/scratch.txt" } })), type);
  }
});

test("path guard: from the main checkout, git/npm writes must target the worktree", () => {
  const dir = project();
  const wt = path.join(WT_ROOT, "crossbow");
  const dev = { agent_id: "d1", agent_type: "sub-agent-developer", cwd: dir };
  const bash = (command, extra = {}) => pathCase(dir, { ...dev, ...extra, tool_name: "Bash", tool_input: { command } });
  for (const c of ["git add -A", "git commit -m x", "git rebase main", "git checkout -b y", "git stash", "git push", "npm install", "npm run build", "npm test"]) {
    assert.ok(denied(bash(c)), c);
  }
  for (const c of ["git status", "git log --oneline -5", "git diff main...HEAD", "ls src", `git -C ${wt} commit -m x`, `npm --prefix ${wt} run build`, `cd ${wt} && git add -A && git commit -m x`]) {
    assert.ok(!denied(bash(c)), c);
  }
  fs.mkdirSync(wt, { recursive: true });
  assert.ok(!denied(bash("git commit -m x", { cwd: wt }))); // shell already in the worktree
});

test("path guard: sub-agents may not touch .claude/memory/*.md", () => {
  const dir = project();
  const f = (n) => ({ tool_name: "Edit", tool_input: { file_path: path.join(dir, ".claude", "memory", n) } });
  assert.ok(denied(pathCase(dir, { agent_id: "d1", agent_type: "sub-agent-developer", cwd: dir, ...f("AGENT-TASKS.md") })));
  assert.ok(denied(pathCase(dir, { agent_id: "a1", agent_type: "sub-agent-artist", cwd: dir, ...f("HUMAN-TASKS.md") })));
  assert.ok(denied(pathCase(dir, { agent_id: "g1", agent_type: "general-purpose", cwd: dir, ...f("HUMAN-TASKS.md") })));
  assert.ok(!denied(pathCase(dir, { cwd: dir, ...f("TASK-LEDGER.md") }))); // orchestrator
});

test("stop guard: nudges an orchestrator that would leave [READY] tasks in the merge queue", () => {
  const dir = project();
  fs.writeFileSync(path.join(dir, ".claude", "memory", "AGENT-TASKS.md"), "- [READY] crossbow — since: x — branch: task/crossbow\n");
  log(dir, [start(dir, "a1", "sub-agent-developer")]); // even with workers running
  const out = run("orchestrator-stop-guard.js", dir, { ...stopInput(dir, mainTranscript(dir, [])), agent_type: "orchestrator" });
  assert.strictEqual(out.decision, "block");
  assert.match(out.reason, /merge queue/);
});

test("stop guard: nudges an idle orchestrator with TODO tasks and free slots, once", () => {
  const dir = project();
  fs.writeFileSync(path.join(dir, ".claude", "memory", "AGENT-TASKS.md"), "- [TODO] Map — done when: x\n- [WAITING] Dialog — on: human\n");
  const t = mainTranscript(dir, []);
  const orch = { ...stopInput(dir, t), agent_type: "orchestrator" };
  const out = run("orchestrator-stop-guard.js", dir, orch);
  assert.strictEqual(out.decision, "block");
  assert.match(out.reason, /1 TODO\/QUEUED task/);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, { ...orch, stop_hook_active: true }), null);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, stopInput(dir, t)), null); // not the orchestrator
  log(dir, [start(dir, "a1", "sub-agent-developer")]);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, orch), null); // a worker will wake it
  const idle = project();
  fs.writeFileSync(path.join(idle, ".claude", "memory", "AGENT-TASKS.md"), "- [WAITING] Dialog — on: human\n");
  assert.strictEqual(run("orchestrator-stop-guard.js", idle, { ...stopInput(idle, mainTranscript(idle, [])), agent_type: "orchestrator" }), null);
});

test("session-start: crash right after spawning reports pending lines and orphaned branches", () => {
  const { dir, g } = repo();
  g("worktree", "add", "-q", path.join(dir, "wt"), "-b", "task/dice");
  fs.writeFileSync(path.join(dir, "wt", "h.txt"), "x");
  execFileSync("git", ["-C", path.join(dir, "wt"), "add", "h.txt"]);
  execFileSync("git", ["-C", path.join(dir, "wt"), "commit", "-q", "-m", "dice: add roll"]);
  g("worktree", "remove", "--force", path.join(dir, "wt"));
  fs.writeFileSync(path.join(dir, ".claude", "memory", "AGENT-TASKS.md"), "- [IN-PROGRESS] dice — stage: developer (1/1) — agent: sub-agent-developer (pending) — since: x — done when: y\n");
  const text = run("session-start.js", dir, { session_id: "NEW", agent_type: "orchestrator" }).hookSpecificOutput.additionalContext;
  assert.match(text, /"dice": ORPHANED, no agent id/);
  assert.match(text, /Leftover branch task\/dice \(1 unmerged commit\(s\), no worktree\): dice: add roll/);
});

test("guard: resuming a stopped worker with SendMessage needs a free slot; messaging a running one doesn't", () => {
  const dir = project();
  log(dir, [
    start(dir, "a1", "sub-agent-developer"),
    start(dir, "a2", "sub-agent-developer"),
    start(dir, "a3", "sub-agent-developer"),
    start(dir, "d1", "sub-agent-developer", 20),
    { ts: ago(5), event: "stop", session_id: "S", agent_id: "d1", agent_type: "sub-agent-developer", status: "DONE" },
  ]);
  const msg = (to) => ({ session_id: "S", hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_input: { to, message: "rebase" } });
  const out = run("agent-guard.js", dir, msg("d1"));
  assert.ok(denied(out));
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /QUEUED/);
  assert.ok(!denied(run("agent-guard.js", dir, msg("a1")))); // still running: just a message
  assert.ok(!denied(run("agent-guard.js", dir, msg("nobody"))));
  log(dir, [{ ts: ago(0), event: "stop", session_id: "S", agent_id: "a1", agent_type: "sub-agent-developer", status: "DONE" }]);
  assert.ok(!denied(run("agent-guard.js", dir, msg("d1")))); // a slot freed up
});

test("guard: an agent resumed after a stop counts as running again", () => {
  const dir = project();
  const stopped = (id, min) => ({ ts: ago(min), event: "stop", session_id: "S", agent_id: id, agent_type: "sub-agent-developer", status: "DONE" });
  log(dir, [
    start(dir, "r1", "sub-agent-developer", 10), stopped("r1", 8), start(dir, "r1", "sub-agent-developer", 1),
    start(dir, "r2", "sub-agent-developer", 10), stopped("r2", 8), start(dir, "r2", "sub-agent-developer", 1),
    start(dir, "r3", "sub-agent-developer", 10), stopped("r3", 8), start(dir, "r3", "sub-agent-developer", 1),
  ]);
  const out = run("agent-guard.js", dir, spawn("sub-agent-developer"));
  assert.ok(denied(out));
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /At capacity: 3\/3/);
  // and the stop guard's idle nudge doesn't fire while they run
  fs.writeFileSync(path.join(dir, ".claude", "memory", "AGENT-TASKS.md"), "- [TODO] x — done when: y\n");
  const t = mainTranscript(dir, [[0, "Bash", { command: "r1 r2 r3" }]]);
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, { ...stopInput(dir, t), agent_type: "orchestrator" }), null);
});

// ---- usage cap ----

function usage(dir, state) {
  fs.writeFileSync(path.join(dir, ".claude", "memory", "usage-cap.json"), JSON.stringify({ checked: Date.now(), ...state })); // fresh: no endpoint call
}
const usageState = (dir) => JSON.parse(fs.readFileSync(path.join(dir, ".claude", "memory", "usage-cap.json"), "utf8"));
const tool = (extra = {}) => ({ session_id: "S", hook_event_name: "PostToolUse", agent_type: "orchestrator", tool_name: "Read", ...extra });
const told = (out) => (out && out.hookSpecificOutput && out.hookSpecificOutput.additionalContext) || null;

test("usage cap: tells only the orchestrator's main session, once per level change", () => {
  const dir = project();
  usage(dir, { line: "USAGE: ORANGE 80% — x", level: "ORANGE" });
  assert.strictEqual(run("usage-cap.js", dir, tool({ agent_id: "a1", agent_type: "sub-agent-developer" })), null);
  assert.strictEqual(run("usage-cap.js", dir, tool({ agent_id: "a1" })), null); // a sub-agent, even one named like it
  assert.strictEqual(run("usage-cap.js", dir, tool({ agent_type: undefined })), null); // a plain session
  assert.match(told(run("usage-cap.js", dir, tool())), /^Usage cap ORANGE: USAGE: ORANGE 80%/);
  assert.strictEqual(run("usage-cap.js", dir, tool()), null); // already told
  usage(dir, { ...usageState(dir), line: "USAGE: RED 95% — x", level: "RED" });
  const stop = run("usage-cap.js", dir, tool({ hook_event_name: "Stop" }));
  assert.match(told(stop), /^Usage cap RED/);
  assert.strictEqual(stop.hookSpecificOutput.hookEventName, "Stop");
  usage(dir, { ...usageState(dir), line: "USAGE: GREEN 10% — x", level: "GREEN" });
  assert.match(told(run("usage-cap.js", dir, tool())), /^Usage cap recovered/);
  assert.strictEqual(run("usage-cap.js", dir, tool()), null);
});

test("usage cap: GREEN with no earlier warning says nothing", () => {
  const dir = project();
  usage(dir, { line: "USAGE: GREEN 10% — x", level: "GREEN" });
  assert.strictEqual(run("usage-cap.js", dir, tool()), null);
  assert.strictEqual(run("usage-cap.js", dir, { session_id: "S", hook_event_name: "SubagentStop", agent_id: "a1", agent_type: "orchestrator" }), null);
});

test("stop guard: no idle nudge while usage is ORANGE or RED", () => {
  const dir = project();
  fs.writeFileSync(path.join(dir, ".claude", "memory", "AGENT-TASKS.md"), "- [TODO] crossbow — stages: developer\n");
  const orch = { ...stopInput(dir, mainTranscript(dir, [])), agent_type: "orchestrator" };
  usage(dir, { level: "RED" });
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, orch), null);
  usage(dir, { level: "GREEN" });
  assert.strictEqual(run("orchestrator-stop-guard.js", dir, orch).decision, "block");
});
