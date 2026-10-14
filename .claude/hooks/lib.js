// Shared helpers for the agent-pipeline hooks. No dependencies: plain Node.
const fs = require("fs");
const path = require("path");

const projectDir = () => process.env.CLAUDE_PROJECT_DIR || process.cwd();
const eventsLog = () => path.join(projectDir(), ".claude", "memory", "agent-events.log");
// Last plan-usage reading, written by usage-cap.js: { checked, line, level, notified }.
const usageFile = () => path.join(projectDir(), ".claude", "memory", "usage-cap.json");
// Task worktrees live outside the repo (so main's Vitest/tsc/Vite never see them): <projectDir>/../z-day-worktrees/<slug>.
const worktreesDir = () => process.env.ZDAY_WORKTREES_DIR || path.join(path.dirname(path.resolve(projectDir())), "z-day-worktrees");

// Pipeline limits. Override any of them per machine with an env var in .claude/settings.local.json.
const LIMITS = {
  // Max worker agents (artist, sound, developer, resolver) the orchestrator may run at once.
  maxWorkers: Number(process.env.ZDAY_MAX_WORKERS) || 3,
  // A started agent whose transcript hasn't changed for this long is presumed dead and frees its slot.
  staleMs: (Number(process.env.ZDAY_STALE_MINUTES) || 45) * 60 * 1000,
  // Below this much free disk the session-start report warns: each worktree is a checkout plus node_modules.
  minFreeGb: process.env.ZDAY_MIN_FREE_GB != null ? Number(process.env.ZDAY_MIN_FREE_GB) : 4,
  // A spawn the guard allowed but whose SubagentStart hasn't been logged yet holds a slot this long.
  reserveMs: 2 * 60 * 1000,
};

// Agents that do task work and count against LIMITS.maxWorkers. Only the orchestrator may spawn them.
const WORKER_TYPES = new Set([
  "sub-agent-developer",
  "sub-agent-artist",
  "sub-agent-sound-design",
  "sub-agent-merge-conflict-resolver",
  "general-purpose",
  "claude",
]);
// Pipeline stage agents: they run in a worktree the orchestrator created, never an Agent-tool isolation worktree.
const STAGE_TYPES = new Set([...WORKER_TYPES].filter((t) => t.startsWith("sub-agent-")));
// Agents a sub-agent (developer, resolver) may spawn inside its own run.
const NESTED_ALLOWED = new Set(["Explore", "sub-sub-agent-ci", "sub-sub-agent-qa-tester"]);

function readStdinJson() {
  try {
    return JSON.parse(fs.readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

function readJsonl(file) {
  if (!file || !fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function appendEvent(event) {
  fs.mkdirSync(path.dirname(eventsLog()), { recursive: true });
  fs.appendFileSync(eventsLog(), JSON.stringify(event) + "\n");
}

// Serializes hooks that read-then-append the log (parallel Agent calls fire their hooks at once).
function withLock(fn) {
  const lock = eventsLog() + ".lock";
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      fs.closeSync(fs.openSync(lock, "wx"));
      break;
    } catch {
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 10000) fs.unlinkSync(lock); // left by a crashed hook
      } catch {}
      if (Date.now() > deadline) break; // never hang a tool call on the lock
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    return fn();
  } finally {
    try {
      fs.unlinkSync(lock);
    } catch {}
  }
}

function readUsage() {
  try {
    return JSON.parse(fs.readFileSync(usageFile(), "utf8"));
  } catch {
    return {};
  }
}

// <projects>/<session>.jsonl -> <projects>/<session>/subagents/
function subagentsDir(transcriptPath) {
  if (!transcriptPath) return null;
  return path.join(transcriptPath.replace(/\.jsonl$/, ""), "subagents");
}

function textOf(entry) {
  const content = entry && entry.message && entry.message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
}

// Classify a sub-agent's final message by the report formats in .claude/agents/*.md.
// The first line that starts with a status token wins, so a merge request that mentions
// "CI was BLOCKED earlier" in its body still reads as DONE. Falls back to a loose search.
const LINE_TOKENS = [
  [/^QUESTION:/, "QUESTION"],
  [/^BLOCKED\b/, "BLOCKED"],
  [/^SIGN-OFF\b/, "SIGN-OFF"],
  [/^RESOLVED\b/, "DONE"],
  [/^PASS\b/, "PASS"],
  [/^FAIL\b/, "BLOCKED"],
  [/^Task:/, "DONE"],
  [/^(ASSETS|DONE)\b/, "DONE"],
];
function classify(text) {
  if (!text) return "UNKNOWN";
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[\s>*#`_-]+/, "").replace(/^\*\*|\*\*$/g, "");
    for (const [re, status] of LINE_TOKENS) if (re.test(line)) return status;
  }
  // Loose fallback only toward "needs attention": a stray "SIGN-OFF" in prose ("no SIGN-OFF yet") must not read as done.
  if (/\bQUESTION:/.test(text)) return "QUESTION";
  if (/\bBLOCKED\b/.test(text)) return "BLOCKED";
  return "UNKNOWN";
}

function mtimeMs(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

// Agents of the given types whose latest start/stop event is a start in this session, and that still
// show signs of life. A resumed agent logs start, stop, start: only its latest event counts.
function runningAgents(events, sessionId, types, now = Date.now()) {
  const latest = new Map();
  for (const e of events) if (e.agent_id && (e.event === "start" || e.event === "stop")) latest.set(e.agent_id, e);
  return [...latest.values()].filter(
    (e) =>
      e.event === "start" &&
      e.session_id === sessionId &&
      types.has(e.agent_type) &&
      now - Math.max(Date.parse(e.ts), mtimeMs(e.transcript)) < LIMITS.staleMs
  );
}

// Spawns the guard allowed in the last few minutes that have no matching start yet.
function pendingReserves(events, sessionId, types, now = Date.now()) {
  const recent = (e) => e.session_id === sessionId && types.has(e.agent_type) && now - Date.parse(e.ts) < LIMITS.reserveMs;
  const reserves = events.filter((e) => e.event === "reserve" && recent(e));
  if (!reserves.length) return 0;
  const since = Date.parse(reserves[0].ts);
  const starts = events.filter((e) => e.event === "start" && recent(e) && Date.parse(e.ts) >= since);
  return Math.max(0, reserves.length - starts.length);
}

module.exports = {
  LIMITS,
  WORKER_TYPES,
  STAGE_TYPES,
  NESTED_ALLOWED,
  worktreesDir,
  readStdinJson,
  readJsonl,
  appendEvent,
  withLock,
  eventsLog,
  usageFile,
  readUsage,
  projectDir,
  subagentsDir,
  textOf,
  classify,
  mtimeMs,
  runningAgents,
  pendingReserves,
};
