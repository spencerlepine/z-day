# Map Generation

Tools for generating and regenerating game maps and the world minimap.

## Commands

```bash
# Install dependencies
npm install

# Remove all current map files
rm -rf ../../src/assets/maps/*.json ../../src/assets/maps/*.png

# Generate new map files
node generate-maps.mjs

# Generate minimap from existing map files
node gen-minimap.mjs
```

## Rounded ground tiles

Ground is a single `ground` layer. The generation stages write only the three plain
material GIDs (grass `3201`, dirt `3202`, gravel `3203`); a final post-pass,
`applyGroundTransitions`, then walks the finished layer and rewrites each cell to a
rounded (convex) or donut (concave) tile from the opaque `*-with-*` 3×3 transition
sheets, based on an 8-neighbour bitmask.

Materials stack in one fixed order — `TERRAIN_PRECEDENCE`: gravel < dirt < grass. Grass
rounds over dirt and gravel, dirt rounds over gravel, gravel is never the top material.
An adjacency no painted sheet covers falls back to the plain whole tile and logs a
warning.

Knobs live in `CONFIG.groundTransitions`:

| Knob | Default | Effect |
|---|---|---|
| `enabled` | `true` | Set `false` to reproduce the old blocky output |
| `minFeatureSize` | `4` | Blobs smaller than this (in tiles) are not rounded |
| `eraseUndersizedFeatures` | `true` | Repaint undersized blobs with their dominant neighbour instead of leaving them square |
| `roundDiagonalCorners` | `true` | Use the donut sheet's inner corners for enclosed notches |

`CONFIG.paths.width` must stay >= 2 — at width 1 every path tile has differing neighbours
on both sides at once, which no 3×3 sheet can express, so paths fall back to plain tiles.
