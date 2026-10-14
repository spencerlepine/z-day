# UI textures

```bash
node .claude/tools/art/ui/textures/generate.mjs
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
node generate.mjs --preview-only rivet
```

Writes the "Bunker" menu chrome textures under `content/art-v2/ui/`:

| File | Use |
|---|---|
| `chrome/grime-frame.png` / `chrome/grime-face.png` | Corrosion pitting on frame bands / faces |
| `chrome/rust-streak.png` | Rust drips on frame bands |
| `chrome/rust-bleed.png` | Drips from a window face's top edge (`repeat-x`) |
| `chrome/rivet.png` / `chrome/rivet-small.png` | Corner rivets |
| `chrome/chevron.png` | The Back button's glyph |
| `chrome/hazard.png` | The confirm modal's hazard band |
| `hud/map/radar-badge.png` | The minimap's radar-mode tab |
| `prompts/bubble(-warn).png`, `prompts/tail(-warn).png`, `prompts/keycap.png` | The world tooltip's plate, tail and key cap (nine-sliced by `WorldTooltipSystem`) |

Every texture is drawn at one art pixel per `--ui-art` (see `src/ui/styles/BunkerStyles.ts`) — the
world-tooltip set at one per bubble pixel (`uiSizedWorldText().pixel`) — so keep
them small and pixel-exact: no soft alpha ramps, no anti-aliased diagonals.

**Edit `generate.mjs`, never the PNGs.** Its palette mirrors `UI_THEME` in
`src/ui/styles/SharedStyles.ts`; retune the two together. Output is deterministic (seeded).
