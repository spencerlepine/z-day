# mounted-weapons

Mounted guns, sentries and the tank and humvee hulls their turrets sit on: rotation sheets (one still
pose per facing, plus `fire` and `manned` sheets) shipped to `content/art-v2/world/shared/mounted-weapons/<id>/`.

This tool owns the models (`models/`), the sheet and preview scripts (`scripts/`) and their
`output/`. It renders through the character engine in
`.claude/tools/art/characters/body-sheets` (`spritegen`, the shared palette `palettes/apocalypse.yaml`
and `models/player.model`, which the previews seat at the guns). Change the engine there, never here.

## Setup

Run everything from this folder, with the engine on `PYTHONPATH`:

```bash
cd .claude/tools/art/characters/mounted-weapons
ENGINE="$(git rev-parse --show-toplevel)/.claude/tools/art/characters/body-sheets"
PY="$ENGINE/.venv/bin/python"   # the shared venv (any Python with numpy, pillow, pyyaml works)
export PYTHONPATH="$ENGINE"     # so `$PY -m spritegen` finds the engine
$PY -m spritegen preview models/mounted-mk19.model   # -> output/mounted-mk19/preview/
```

A relative `output.dir` resolves against the tool that owns the model, so these renders land in this
folder's `output/<name>/`, not the engine's.

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
$PY -m spritegen preview models/<name>.model --preview-only
$PY scripts/mounted-weapons/make-previews.py --preview-only <name>   # with the player
```

## Guides

- `scripts/mounted-weapons/README.md`: the mounted guns, full-turn vs coned guns, fire sheets, the tank
  and humvee hulls.
- `scripts/sentry-weapons/README.md`: the sentries.
