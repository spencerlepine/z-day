# Pipeline hooks

Plain Node, no dependencies. Wired in `.claude/settings.json`. Every hook fails open: if a hook crashes, the tool call goes through.

| Hook | Event | Does |
| --- | --- | --- |
| `session-start.js` | SessionStart | Orchestrator sessions only: adds a "Pipeline health report" (orphaned tasks, unmerged results, leftover worktrees and branches, git trouble on main, low disk) to the context. |
| `agent-guard.js` | PreToolUse: Agent, Task, SendMessage | Caps worker agents at 3 (counting SendMessage resumes), requires stage agents to be spawned without `isolation` and with their task worktree (`../z-day-worktrees/<slug>`) named in the prompt, allows one watchdog at a time, and stops sub-agents from spawning anything but Explore, CI, and QA. |
| `path-guard.js` | PreToolUse: Bash, Edit, Write, NotebookEdit | Keeps pipeline agents (stages, CI, QA) out of the main checkout: no file writes there, and no checkout-changing `git`/`npm` commands unless they target the worktree. Keeps sub-agents out of `.claude/memory/*.md`. The watchdog may edit `AGENT-TASKS.md`, the event log, and other agents' prompts. |
| `agent-events.js` | SubagentStart, SubagentStop | Appends start and stop lines (with the classified status) to `.claude/memory/agent-events.log`. |
| `orchestrator-stop-guard.js` | Stop | Blocks the orchestrator from ending a turn while a worker's result is unhandled, while `[READY]` tasks wait in the merge queue, or while it is idle with free slots and TODO tasks. Nudges once per turn. |

## Limits

Defaults live in `LIMITS` in `lib.js`. Override them per machine in `.claude/settings.local.json`:

```json
{ "env": { "ZDAY_MAX_WORKERS": "2", "ZDAY_STALE_MINUTES": "45", "ZDAY_MIN_FREE_GB": "4", "ZDAY_WORKTREES_DIR": "/abs/path" } }
```

Changing the cap also means updating the "3" in `.claude/agents/orchestrator.md` ("Limits") and `.claude/PIPELINE.md`.

## Tests

```
node --test .claude/hooks/test/hooks.test.js
```

Run these after any change to a hook.
