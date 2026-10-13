# SFX Generator

**Status: stub, not implemented.** The sound stage (`.claude/agents/sub-agent-sound-design.md`)
sources sound effects as `.dev/agents/SOUND-DESIGN-AGENT.md` describes until this tool exists.

Intended job: build a sound effect offline from a small model file, the way `bg-music-generator`
builds songs, so the sound agent can make SFX nobody has recorded.

Intended interface (TODO):

```bash
cd tools/sfx-generator
node generate.mjs models/<name>.yaml   # → output/<name>.ogg (git-ignored)
```

Output follows the `AGENTS.md` sound rules: `.ogg` only, shipped with a `<name>-license.txt` beside it.

<!-- TODO(logic): synthesis approach, model schema, loudness target, output/ .gitignore. -->
