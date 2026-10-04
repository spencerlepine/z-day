# UI textures

```bash
node tools/ui-texture-generator/generate.mjs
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

Every texture is drawn at one art pixel per `--ui-art` (see `src/ui/styles/BunkerStyles.ts`), so keep
them small and pixel-exact: no soft alpha ramps, no anti-aliased diagonals.

**Edit `generate.mjs`, never the PNGs.** Its palette mirrors `UI_THEME` in
`src/ui/styles/SharedStyles.ts`; retune the two together. Output is deterministic (seeded).
