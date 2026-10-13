---
name: sub-agent-sound-design
description: Sound stage for the Z-Day pipeline. Use for any task that adds or replaces sound effects, ambience or music. Works in the task's git worktree, commits on the task branch, and returns a stage report with listen-to notes.
tools: Read, Write, Edit, Glob, Grep, Bash, WebFetch, Agent
model: sonnet
color: purple
---

TODO

[NO-OP] To be implemented. This sub-agent is a placeholder for future QA testing of the game.

Do not run, read, or check anything. Reply with exactly this and stop:

```
FAIL (Sub-agent not implemented yet: no-op placeholder)
```

<!--
DRAFT, NOT ACTIVE. Everything below was copied verbatim from the deleted AGENTS.md, to be
finalized later. While the no-op instruction above stands, ignore this section and reply only
with the FAIL message.
-->

## Placeholder: game rules for this stage (from AGENTS.md, to finalize)

### Sound

- **Every feature ships with its sounds. Never leave one for later.** If a change adds anything
  the player should hear, launch the Sound Design Agent in the same task, as a background
  sub-agent for each sound. That covers a weapon, item, enemy, ability, interactable, UI action or
  new area. Give it `.dev/agents/SOUND-DESIGN-AGENT.md` plus a plain-English description of the
  sound and the event that plays it. It sources, installs, credits and wires the sound itself.
  Don't wait on it: runs can go in parallel, one sound or one family per run. Pass its
  "listen to" notes on to the developer. A gap you have to audit for later is what this rule
  prevents.
- `// TODO-HUMAN-ADD-SFX` marks a stand-in only when the agent came back NOT-FOUND or
  HUMAN-DOWNLOAD. It is never a substitute for launching the agent.
- Every sound ships as `.ogg` with a `<name>-license.txt` beside it (source, author, license).
  Only CC0 / CC-BY / OGA-BY; anything not CC0 must also be listed in `CreditsScreenUI.ts`.
