# Haunted Graveyard — St. Vesper's Church

The Haunted Graveyard (room 012), with one gothic church that sprawls four levels down. It isn't part of the plot. It adds depth to the world and rewards exploring. Maps are generated: `tools/seed-map-generator/lib/config/haunted.mjs`.

## Lore
- **St. Vesper's** was built in the 1880s by the Vesper family, silver barons, over catacombs older than the town. The family's worked-out silver mine runs underneath.
- **Father Aldous Crane**, the last priest, found the ossuary below the crypt and started the **Wick**. It was a candle cult that believed the dead could be "kept lit": as long as a candle burned for a body, its soul could not leave it.
- When the outbreak came, the congregation sealed the doors and went down. The Wick took the risen dead as proof. They kept lighting candles all the way to the bottom, where the catacombs had broken into the mine. There they built a shrine of fused bone and wax to the **Hollow Saint**.
- **Clues to place:** the Vesper portraits, the Wick's sigil (a flame inside an inverted arch), wax-drowned saints, Crane's sermon pages, and the tally of candles still burning.

## Levels

| Level | Network | Walls | Theme | Ways down |
|---|---|---|---|---|
| L0 Church | `haunted-church` | gothic-stone, plus haunted-wallpaper side rooms | The T-shaped nave (authored `arena.mask`), the oval rose-window medallion, the oxblood runner, knights, candelabra, chandeliers, jack-o'-lanterns. Halls go off both transept arms to chapels and side rooms (gallery, library, parlour, dining hall, vestry). | Stone stairs in the apse; a trapdoor in the vestry |
| L1 Crypt | `haunted-crypt` | crypt-stone | Family tombs, coffins on biers, sarcophagi, iron gates, plaques | Two holes |
| L2 Catacombs | `haunted-catacombs` | ossuary-bone | Narrow winding galleries, skull piles, ossuary pillars, burial stubs, the Wick's ritual chambers, iron maiden, cages | Two dirt holes |
| L3 The Hollow | `the-hollow` | mine-rock + timber decor | Rough caves and timbered mine galleries, skulls in the dirt, stalagmites, wax pillars, the Hollow Saint's bone altar (`arena` shrine) | — |

All of the lower levels are `_void` (pitch dark without night vision). The levels are `shared` networks with `joins` slots, so the second way down lands in the same level somewhere else. That lets the levels loop: you can come in one way and leave another.

## Shape
The engine features live in `lib/networks.mjs`:
- `jitter` shifts the nodes off the grid.
- Links between nodes in different rows or columns run octilinear: straight, then 45 degrees across, then straight again.
- `diagonals` adds corner-to-corner hallways.
- `bevel` fills a turn's inner corner at 45 degrees.
- `chambers.chamfer` cuts octagonal rooms.
- `arena.mask` takes an authored floor plan.
- `startLinks` keeps the arena's walls whole.

The walls are worked out from the floor alone, so every stepped diagonal draws with the existing wall pieces.

## Enemies / boss (later)
- Skull zombies.
- Wick acolytes: zombies still carrying candles.
- The Hollow Saint at the L3 shrine.
