#!/usr/bin/env node
// PreToolUse hook on Agent/Task/SendMessage: hard guardrails on who may spawn what, and how many at once.
// - The orchestrator (main session) may run at most LIMITS.maxWorkers worker agents at once.
// - Stage agents (sub-agent-*) run in the task worktree the orchestrator created: no `isolation`,
//   and the prompt must name a worktree under worktreesDir().
// - Only one watchdog runs at a time.
// - Sub-agents may only spawn Explore, CI, and QA agents (no fan-out of workers), in the foreground.
// - Resuming a finished worker with SendMessage starts it again, so it needs a free slot too.
// Allowed worker spawns are logged as "reserve" events so parallel Agent calls in one message
// can't all slip under the cap before their SubagentStart lines are written.
const {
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
  runningAgents,
  pendingReserves,
} = require("./lib");

const input = readStdinJson();
const tool = input.tool_input || {};
let type = tool.subagent_type || "general-purpose";

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
    })
  );
  process.exit(0);
}

try {
  // Called from inside a sub-agent.
  if (input.agent_id) {
    if (input.tool_name === "SendMessage") process.exit(0);
    if (tool.subagent_type === "fork") process.exit(0); // a fork is the same agent; its type is checked where it runs
    if (!NESTED_ALLOWED.has(type)) {
      deny(
        `Sub-agents may only spawn ${[...NESTED_ALLOWED].join(", ")}. ` +
          `"${type}" work is assigned by the orchestrator: report it in your result (or return QUESTION:/BLOCKED) instead.`
      );
    }
    if (tool.run_in_background !== false) {
      deny(
        "Run helper agents in the foreground: pass run_in_background: false. You need this agent's result before you " +
          "continue, and if you finish while it runs, your report goes out without it."
      );
    }
    process.exit(0);
  }

  // Called from the main session (the orchestrator).
  if (input.tool_name === "SendMessage") {
    // Only a resume of a stopped worker takes a slot; messages to running agents are free.
    const mine = readJsonl(eventsLog()).filter((e) => e.agent_id && e.agent_id === tool.to && (e.event === "start" || e.event === "stop"));
    const last = mine[mine.length - 1];
    if (!last || last.event !== "stop" || !WORKER_TYPES.has(last.agent_type)) process.exit(0);
    type = last.agent_type;
  } else if (STAGE_TYPES.has(type)) {
    if (tool.isolation) {
      deny(
        `Don't pass isolation to ${type}: stages share the task worktree you created with git worktree add ` +
          `(${worktreesDir()}/<slug>). Drop the isolation field and name that worktree in the prompt.`
      );
    }
    if (!String(tool.prompt || "").includes(worktreesDir() + "/")) {
      deny(
        `The ${type} prompt must name its task worktree by absolute path (${worktreesDir()}/<slug>). ` +
          "Create it first (Pipeline step 3), then spawn the stage with that path."
      );
    }
  }

  const reason = withLock(() => {
    const events = readJsonl(eventsLog());
    const reserve = () =>
      appendEvent({ ts: new Date().toISOString(), event: "reserve", session_id: input.session_id, agent_type: type, description: tool.description || null });

    if (type === "sub-agent-watchdog") {
      const watchdogs = new Set(["sub-agent-watchdog"]);
      if (runningAgents(events, input.session_id, watchdogs).length || pendingReserves(events, input.session_id, watchdogs)) {
        return "A watchdog run is already in progress. Skip this tick; the next one will run.";
      }
      reserve();
      return null;
    }

    if (!WORKER_TYPES.has(type)) return null;

    const live = runningAgents(events, input.session_id, WORKER_TYPES);
    const pending = pendingReserves(events, input.session_id, WORKER_TYPES);
    if (live.length + pending >= LIMITS.maxWorkers) {
      const list = live.map((e) => `${e.agent_type} (${e.agent_id})${e.description ? ` "${e.description}"` : ""}`);
      if (pending) list.push(`${pending} spawn(s) starting now`);
      return (
        `At capacity: ${live.length + pending}/${LIMITS.maxWorkers} worker agents already running: ${list.join("; ")}. ` +
        (input.tool_name === "SendMessage"
          ? "Resuming a finished agent starts it again and needs a free slot. Mark the task [QUEUED] and resume it first when a slot frees."
          : "Do not start another one now. Leave the task TODO (revert it if you already marked it IN-PROGRESS), " +
            "end your turn, and delegate it when a running agent's completion notification arrives.")
      );
    }
    reserve();
    return null;
  });
  if (reason) deny(reason);
} catch {
  // A guard bug must never block the pipeline.
}
process.exit(0);
