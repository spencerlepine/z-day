---
name: sub-agent-sound-design
description: Sound stage for the Z-Day pipeline. Use for any task that adds or replaces sound effects, ambience or music. Works in the task's git worktree, commits on the task branch, and returns a stage report with listen-to notes.
tools: Read, Write, Edit, Glob, Grep, Bash, WebFetch, Agent
model: sonnet
color: purple
---

## Role

TODO

## Available Tools

One tool per kind of sound. Pick every tool the task needs (a new zombie can need `voice` and `library-import`). Read a tool's folder before using it.

| Tool | Description | When to use | Path |
|---|---|---|---|
| music | Loopable retro songs rendered from editable song models, with loop points | New or changed region, biome, boss or menu music | `~/workplace/z-day/.claude/tools/audio/music` |
| sfx | One-shot sound effects synthesized from a small model file | Sounds nobody has recorded: UI blips, pickups, abstract or sci-fi sounds, layered impacts | `~/workplace/z-day/.claude/tools/audio/sfx` |
| ambient | Seamless room-tone loops and random one-shots per region or interior | Background ambience for an area or room (rain, wind, sewer drips, distant shots) | `~/workplace/z-day/.claude/tools/audio/ambient` |
| voice | Vocal sets per creature (idle, alert, attack, hurt, death) built from a base sound | A new or changed enemy, boss, animal or human vocal | `~/workplace/z-day/.claude/tools/audio/voice` |
| library-import | Searches CC0 libraries, downloads, trims, fades, normalizes loudness, converts to .ogg and writes the license file | Any sound sourced from outside: firearms, footsteps, field recordings, or a base sound for `voice` or `ambient` | `~/workplace/z-day/.claude/tools/audio/library-import` |

## Checklist / Task

TODO

## Output

[NO-OP] This sub-agent is a placeholder, it has not been implemented yet.

Do not run, read, or check anything. Reply with exactly this and stop:

```
FAIL (Sub-agent not implemented yet: no-op placeholder)
```
