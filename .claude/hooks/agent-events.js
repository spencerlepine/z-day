#!/usr/bin/env node
// SubagentStart / SubagentStop hook: appends one JSON line per event to .claude/memory/agent-events.log.
// The orchestrator's Stop guard and the session-start health report read this log.
const fs = require("fs");
const path = require("path");
const { readStdinJson, readJsonl, appendEvent, subagentsDir, textOf, classify } = require("./lib");

const input = readStdinJson();
const agentId = input.agent_id || null;
const dir = subagentsDir(input.transcript_path);
const transcript =
  input.agent_transcript_path || (dir && agentId ? path.join(dir, `agent-${agentId}.jsonl`) : null);

let meta = {};
try {
  meta = JSON.parse(fs.readFileSync(path.join(dir, `agent-${agentId}.meta.json`), "utf8"));
} catch {
  // meta file may not exist yet at start; depth defaults below
}

const event = {
  ts: new Date().toISOString(),
  event: input.hook_event_name === "SubagentStart" ? "start" : "stop",
  session_id: input.session_id || null,
  agent_id: agentId,
  agent_type: input.agent_type || meta.agentType || null,
  depth: meta.spawnDepth || null,
  description: meta.description || null,
  transcript,
};

if (event.event === "stop") {
  let last = input.last_assistant_message || "";
  if (!last) {
    const entries = readJsonl(transcript).filter((e) => e.type === "assistant" && textOf(e));
    last = entries.length ? textOf(entries[entries.length - 1]) : "";
  }
  event.status = classify(last);
  event.summary = last.trim().slice(0, 300);
}

try {
  appendEvent(event);
} catch {
  // never fail the agent because logging failed
}
process.exit(0);
