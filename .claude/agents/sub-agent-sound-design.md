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

Only `music` is built so far, and it still lives at `~/workplace/z-day/tools/bg-music-generator` (its `.claude/tools/audio/music` folder is a placeholder until it moves). The other four folders are placeholders. Until a tool exists, work as its `PLACEHOLDER.txt` and `.dev/agents/SOUND-DESIGN-AGENT.md` describe.

### How the tools make sound: two copies

A tool builds every sound from source files you edit (song schemas, sound models, a sourced recording plus its trim and level settings), and the result can land in two places:

1. **`<tool>/output/`**: the scratch copy. Renders, test loops, QA plots and iterations go here. It is git-ignored and the game never reads it.
2. **`src/assets/sfx/<category>/`**: the game's copy. This is what the game plays and what you commit. Every `.ogg` there has a `<name>-license.txt` beside it.

So the loop is: edit the source, render to `output/`, listen and check (seam, loudness), repeat, and only when the sound is final put it in the game. Never edit an `.ogg` in `src/assets/` by hand. To change a shipped sound, change its source and render it again. Commit the source together with the shipped files.

The game's build fails on any file in `src/assets/` that nothing in the game references, so ship only sounds the game plays.

How each tool ships:

- **music** (`tools/bg-music-generator`): `uv run python generate.py song-schemas/<name>.yaml` renders `output/<name>.wav`, `.ogg` and `.loop.json`. It has no ship step yet: copy the finished `.ogg` into `src/assets/sfx/music/` by hand.
- **sfx, ambient, voice, library-import**: not built. When you build one, give it the same contract: `output/` for iteration, and a ship step that writes `src/assets/sfx/<category>/` together with the license file.

## Checklist / Task

TODO

## Output

[NO-OP] This sub-agent is a placeholder, it has not been implemented yet.

Do not run, read, or check anything. Reply with exactly this and stop:

```
FAIL (Sub-agent not implemented yet: no-op placeholder)
```
