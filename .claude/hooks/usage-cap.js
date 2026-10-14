#!/usr/bin/env node
// SubagentStop / PostToolUse / Stop hook: tells the orchestrator when the account's Claude plan usage
// reaches ORANGE (75%) or RED (90%), and again when it is back to GREEN.
// - Refreshes .claude/memory/usage-cap.json by running usage-cap.sh, at most once per REFRESH_MS
//   (the usage endpoint rate-limits). Refreshes happen when any sub-agent stops, and on the
//   orchestrator's own tool calls and turn ends, so a long quiet stretch still gets a fresh reading.
// - Only the orchestrator's main session is told (no agent_id, agent_type "orchestrator"): one
//   additionalContext message per level change, on its next tool result or turn end.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { readStdinJson, usageFile, readUsage, withLock } = require("./lib");

const REFRESH_MS = 5 * 60 * 1000;
const WARN = new Set(["ORANGE", "RED"]);

const input = readStdinJson();
const event = input.hook_event_name;
const orchestrator = !input.agent_id && input.agent_type === "orchestrator";

function save(state) {
  fs.mkdirSync(path.dirname(usageFile()), { recursive: true });
  fs.writeFileSync(usageFile(), JSON.stringify(state) + "\n");
}

function refresh() {
  // Claim the refresh under the lock, so parallel sub-agent stops call the endpoint once.
  const claimed = withLock(() => {
    const state = readUsage();
    if (Date.now() - (state.checked || 0) < REFRESH_MS) return false;
    save({ ...state, checked: Date.now() });
    return true;
  });
  if (!claimed) return;
  const r = spawnSync("bash", [path.join(__dirname, "usage-cap.sh")], { encoding: "utf8", timeout: 30000 });
  const line = String(r.stdout || "").trim().split("\n").pop() || "USAGE: UNKNOWN — usage-cap.sh printed nothing";
  const level = (line.match(/^USAGE: (GREEN|ORANGE|RED)\b/) || [])[1];
  withLock(() => {
    const state = readUsage();
    // UNKNOWN keeps the last known level, so a network blip neither raises nor clears a warning.
    save({ ...state, line, level: level || state.level });
  });
}

function notify() {
  const message = withLock(() => {
    const state = readUsage();
    const { level, notified } = state;
    if (!level || level === notified) return null;
    if (level === "GREEN" && !WARN.has(notified)) return null;
    save({ ...state, notified: level });
    return level === "GREEN"
      ? `Usage cap recovered: ${state.line}\nResume normal work (see "Usage cap" in your prompt).`
      : `Usage cap ${level}: ${state.line}\nFollow "Usage cap" in your prompt.`;
  });
  if (!message) return;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: message } }));
}

try {
  if (event === "SubagentStop" || orchestrator) refresh();
  if (orchestrator && (event === "PostToolUse" || event === "Stop")) notify();
} catch {
  // A usage check must never block the pipeline.
}
process.exit(0);
