# Pipeline hooks

Plain Node, no dependencies. Wired in `.claude/settings.json`. Every hook fails open: if a hook crashes, the tool call goes through.

| Hook | Event | Does |
| --- | --- | --- |
| `session-start.js` | SessionStart | Orchestrator sessions only: adds a "Pipeline health report" (orphaned tasks, unmerged results, leftover worktrees and branches, git trouble on main, low disk) to the context. |
| `agent-guard.js` | PreToolUse: Agent, Task, SendMessage | Caps worker agents at 3 (counting SendMessage resumes), requires stage agents to be spawned without `isolation` and with their task worktree (`../z-day-worktrees/<slug>`) named in the prompt, and stops sub-agents from spawning anything but Explore, CI, and QA. |
| `path-guard.js` | PreToolUse: Bash, Edit, Write, NotebookEdit | Keeps pipeline agents (stages, CI, QA) out of the main checkout: no file writes there, and no checkout-changing `git`/`npm` commands unless they target the worktree. Keeps sub-agents out of `.claude/memory/*.md`. |
| `agent-events.js` | SubagentStart, SubagentStop | Appends start and stop lines (with the classified status) to `.claude/memory/agent-events.log`. |
| `orchestrator-stop-guard.js` | Stop | Blocks the orchestrator from ending a turn while a worker's result is unhandled, while `[READY]` tasks wait in the merge queue, or while it is idle with free slots and TODO tasks (skipped while usage is ORANGE or RED). Nudges once per turn. |
| `usage-cap.js` | SubagentStop, PostToolUse, Stop | Runs `usage-cap.sh` (at most every 5 minutes) and caches its line in `.claude/memory/usage-cap.json`. Tells the orchestrator's main session, and no other agent, when plan usage turns ORANGE (75%) or RED (90%), and when it is GREEN again. |

## Usage cap

`usage-cap.sh` reads Claude Code's OAuth token (macOS Keychain item `Claude Code-credentials`, or
`~/.claude/.credentials.json`) and calls `https://api.anthropic.com/api/oauth/usage`, the endpoint
`/usage` reads. Usage is account-wide: every session, chat and agent counts. It prints one line:

```
USAGE: ORANGE 80% — session(5h) 80% (resets 2026-10-12 19:00Z, in 1h39m), weekly 50% (resets 2026-10-15 13:00Z, in 2d19h39m) | resume_at 2026-10-12 19:05Z (in 1h44m) resume_cron "5 12 12 10 *"
```

The level is the worst window: GREEN under 75%, ORANGE under 90%, RED otherwise. `resume_at` is the
latest reset among windows at 75% or more, plus 5 minutes; `resume_cron` is the same time as a
local-time cron spec for CronCreate. On Bedrock, Vertex, Foundry or an API key there is no plan cap,
and it prints `GREEN 0%`. Errors print `USAGE: UNKNOWN — <reason>`, which keeps the last known
level. Needs `jq` and `curl`. Run `bash .claude/hooks/usage-cap.sh` to check by hand.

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
