# UI textures

```bash
node .claude/tools/art/ui/textures/generate.mjs
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `src/assets`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
node generate.mjs --preview-only rivet
```

Writes the "Bunker" menu chrome textures to `src/assets/sprites/ui/`:

| File | Use |
|---|---|
| `32x32-grime-frame.png` / `32x32-grime-face.png` | Corrosion pitting on frame bands / faces |
| `32x32-rust-streak.png` | Rust drips on frame bands |
| `48x20-rust-bleed.png` | Drips from a window face's top edge (`repeat-x`) |
| `5x5-rivet.png` / `4x4-rivet-small.png` | Corner rivets |
| `4x7-chevron.png` | The Back button's glyph |
| `8x8-hazard.png` | The confirm modal's hazard band |
| `10x10-radar-badge.png` | The minimap's radar-mode tab |
| `9x9-world-bubble(-warn).png`, `8x4-world-tail(-warn).png`, `5x5-world-keycap.png` | The world tooltip's plate, tail and key cap (nine-sliced by `WorldTooltipSystem`) |

Every texture is drawn at one art pixel per `--ui-art` (see `src/ui/styles/BunkerStyles.ts`) — the
world-tooltip set at one per bubble pixel (`uiSizedWorldText().pixel`) — so keep
them small and pixel-exact: no soft alpha ramps, no anti-aliased diagonals.

**Edit `generate.mjs`, never the PNGs.** Its palette mirrors `UI_THEME` in
`src/ui/styles/SharedStyles.ts`; retune the two together. Output is deterministic (seeded).
