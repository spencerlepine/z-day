#!/usr/bin/env node
// Stop hook: refuses to let the main session end its turn while a direct worker sub-agent's result
// has not been acted on. A result counts as handled once a later tool call mentions the agent's id
// (SendMessage to it, the task-board edit that moves its line on, a HUMAN-TASKS entry), or the
// human was asked with AskUserQuestion after it arrived.
// It also nudges an orchestrator that is about to go idle with [READY] tasks still in the merge
// queue, or with free worker slots and TODO tasks on the board: background agents are the only
// thing that wakes it, so an idle pipeline stays idle. That nudge is skipped while plan usage is
// ORANGE or RED (usage-cap.js), since the orchestrator is then meant to hold new work.
// Reads .claude/memory/agent-events.log written by agent-events.js.
const fs = require("fs");
const path = require("path");
const { readStdinJson, readJsonl, eventsLog, projectDir, WORKER_TYPES, LIMITS, runningAgents, pendingReserves, readUsage } = require("./lib");

const input = readStdinJson();
if (input.stop_hook_active) process.exit(0); // already nudged once this turn; don't loop

const DAY_MS = 24 * 60 * 60 * 1000;

function block(reason) {
  process.stdout.write(JSON.stringify({ decision: "block", reason }));
  process.exit(0);
}

// Free slots and TODO work, but nothing running that would wake the orchestrator up again.
function idleNudge(events) {
  if (input.agent_type !== "orchestrator") return;
  let board = "";
  try {
    board = fs.readFileSync(path.join(projectDir(), ".claude", "memory", "AGENT-TASKS.md"), "utf8");
  } catch {
    return;
  }
  const ready = board.split("\n").filter((l) => /^- \[READY\]/.test(l));
  if (ready.length) {
    block(
      `${ready.length} task(s) are [READY] in the merge queue. Merge them now, one at a time (Pipeline steps 5–6). ` +
        "If one can't merge until the human acts (e.g. their uncommitted edits block the fast-forward), make sure they've been asked, then stop."
    );
  }
  const todo = board.split("\n").filter((l) => /^- \[(TODO|QUEUED)\]/.test(l));
  if (!todo.length) return;
  if (["ORANGE", "RED"].includes(readUsage().level)) return;
  const busy = runningAgents(events, input.session_id, WORKER_TYPES).length + pendingReserves(events, input.session_id, WORKER_TYPES);
  if (busy > 0) return;
  block(
    `No worker agents are running, ${LIMITS.maxWorkers} slots are free, and the board has ${todo.length} TODO/QUEUED task(s). ` +
      "Nothing will wake you once you stop. Delegate the runnable ones now (Pipeline step 7). " +
      "If none can run (each waits on the human or on another task), mark them [WAITING] or [SCHEDULED] so the board says why, then stop."
  );
}

try {
  const events = readJsonl(eventsLog());
  const pending = events.filter(
    (e) =>
      e.event === "stop" &&
      e.session_id === input.session_id &&
      (e.depth == null || e.depth <= 1) &&
      WORKER_TYPES.has(e.agent_type) &&
      Date.now() - Date.parse(e.ts) < DAY_MS
  );
  if (!pending.length) {
    idleNudge(events);
    process.exit(0);
  }

  // Every tool call the main session made: when, which tool, and its serialized input.
  const calls = readJsonl(input.transcript_path)
    .filter((e) => e.type === "assistant" && Array.isArray(e.message && e.message.content))
    .flatMap((e) =>
      e.message.content
        .filter((c) => c.type === "tool_use")
        .map((c) => ({ t: Date.parse(e.timestamp), name: c.name, input: JSON.stringify(c.input || {}) }))
    );

  let humanList = "";
  try {
    humanList = fs.readFileSync(path.join(projectDir(), ".claude", "memory", "HUMAN-TASKS.md"), "utf8");
  } catch {}

  const unhandled = pending.filter((e) => {
    const t = Date.parse(e.ts);
    if (humanList.includes(e.agent_id)) return false;
    return !calls.some((c) => c.t > t && (c.name === "AskUserQuestion" || c.input.includes(e.agent_id)));
  });
  if (!unhandled.length) {
    idleNudge(events);
    process.exit(0);
  }

  const lines = unhandled.map(
    (e) => `- ${e.agent_type || "sub-agent"} (${e.agent_id}) returned ${e.status} — ${(e.summary || "").split("\n")[0]}`
  );
  block(
    "A sub-agent result is waiting and you haven't acted on it:\n" +
      lines.join("\n") +
      "\nDONE: start the next stage, or mark it [READY] and merge it (Pipeline steps 4–6). " +
      "QUESTION: mark the task [WAITING], ask the human with AskUserQuestion, then resume the agent. " +
      "BLOCKED/UNKNOWN: follow the Recovery playbook in your prompt."
  );
} catch {
  // never trap the session because the guard broke
}
process.exit(0);
