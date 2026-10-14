# The Mines — Vesper Silver Mine No. 2 ("the Deep Lode")

A big mine area: an outdoor maze of ledges, cliffs, waste dumps and rail trestles with many ways in, over a mine that
goes five layers down. Like the haunted church (`.dev/features/HAUNTED-CHURCH-DESIGN.md`) it rewards exploring; unlike
the sewers, the overworld reaches **straight down**: some doors drop you into layer 3 at once, and ladders/hatches climb
back to layer 1. Art only so far; maps are generated (a later task writes `.claude/tools/data/maps/lib/config/mines.mjs`
on the `haunted.mjs` pattern: COMPLEX networks, `shared` levels with `joins`, `_void` lower levels).

## Lore
- The Vesper family's second, deeper silver mine, worked 1890s-1950s, reopened by a salvage outfit just before the
  outbreak. The old Vesper mine under St. Vesper's church is the same ore body: L3 here is next to The Hollow.
- When the outbreak came the night shift was below. The foreman, **Amos Rook**, ordered the cage stopped and the
  portals blasted shut to keep the dead out of town. The miners were sealed in with them.
- Deep in the workings the crews had broken into a geode cavern full of pale glowing crystal (the "Motherlode").
  Whatever grows there changed the dead who wandered down. The brass check-tag board in the lamp room still has
  every tag of the night shift hanging: nobody came back up.
- Clues: Rook's blasting log, the check-tag board, the survey map with the Motherlode circled, chalk tallies on the
  timbers, the blown portals.

## Layer graph
```
                    L0 OVERWORLD (outdoor: ledges, cliffs, maze of dumps & trestles)
   adit A (timber portal) --+   adit B (boarded)  shaft collar C   headframe D   caved portal E   magazine F
            |               |        |                 |               |              |              |
            v               v        v                 | (drop)        | (cage)       v              v
          L1 UPPER GALLERIES  <---------- ladders / winze hatches up -------------  L1 (east end)  L1 magazine room
            |   \ ladder holes / winzes                 |               |
            v    v                                      v               |
          L2 ORE WORKINGS  <---- ladders up ----    (C lands here)      |
            |   \ ore-pass drops (one-way)                              |
            v    v                                                      v
          L3 FLOODED DEEP  <------------------------------------ (D's cage lands here)
            |   the sump / winze down (one way in, the cage shaft's bottom)
            v
          L4 THE MOTHERLODE (boss cavern)  -- rope/ladder back up to L3; L3 ladder shafts back up to L1
```
- **Several overworld doors per layer**, at different ledge heights: two adits and the magazine into L1, the open
  shaft collar C straight into L2 (a drop: one way), the headframe D's cage straight to L3. Every layer is a `shared`
  network with `joins`, so a second way down lands in the same level elsewhere (loops, like the church).
- **Back up**: every level L2-L4 has at least one timber ladder up (`mine-links` ladder up / winze hatch); L3's ladder
  shafts climb **all the way to L1** (the "escapeway"), so a player who dropped in can always get out.
- **One-way drops** (ore pass, open collar) are flagged in the doc of each link; all other links are two-way doors.

## Layers and zones
| Layer | Walls | Floor | Zones | Theme / props |
|---|---|---|---|---|
| L0 Overworld | ledges/cliffs (`ledge-tile-generator`), outdoor walls | dirt, gravel, rail-road path | portal yard, waste dumps, trestle crossing, headframe yard, office row, magazine bank | buildings below; `mine-yard-props` tailings, slag, trestles, boiler, cable reel, ore bin, mule wagon, signs, bell post; `mine-entrances` portals/collars; existing boulders, junk, carts |
| L1 Upper galleries | `mine-rock`, `shored-earth` (rooms) | `mine-stone` + `mine-floor-decals` rails | haulage tunnels, lamp room, change house, foreman's office, powder magazine, stables | `mine-camp-props` (desk, map table, safe, lockers, basket hoist, bunks, lamp rack, check-tag board, stove), `mine-blasting-props` (crate stacks, kegs, detonators, magazine shelves), `mine-props` carts/lanterns |
| L2 Ore workings | `mine-rock` (+ ore/timber decor) | `mine-stone`, rails, switches, turntable | stopes, ore chutes, crusher station, hoist room, drill faces | `mine-workings-props` (ore-vein rocks, rail curves/switch/turntable, windlass, hoist, cage, crusher, stamp mill, sluice, timber sets, collapsed raise, pumps), drills and charged faces from blasting |
| L3 Flooded deep | `mine-wet-rock` | `mine-stone` + `mine-deep-props` pools | flooded drifts (`channel`), pump station, drowned cage bottom, crystal seams, fungus grotto | `mine-deep-props` pools, sunk cart, drowned miner, staff gauge, hoses, crystals, fungus; `haunted-depths-props` stalagmites, skulls, webbed corpse |
| L4 The Motherlode | `mine-crystal` | `mine-stone` | geode cavern (`arena` mask), nest, offering ring, crushed cage | `mine-deep-props` Motherlode heart, the nest, offering ring, crushed cage, big crystals |

## Buildings (`buildings-mines`, .claude/tools/art/world/structures/buildings)
Headframe + shaft house (timber, and a later steel one; the door is the cage to L3), tipple / ore bin, mine office
shack, assay shed, powder magazine (into L1's magazine room), hoist house, change house / bunkhouse. Interiors reuse
`mine-camp-props` / `mine-blasting-props` and `shored-earth` / `stud-plywood` walls.

## Enemies and boss (concept only, no sprites)
- **Miner zombie** (L1-L3): hard hat, cap lamp still lit (a moving light in the `_void` dark), swings a pickaxe.
- **Blaster** (L1-L2): a zombie with a satchel of dynamite; explodes when killed (dynamite crates nearby chain).
- **Drowned miner** (L3): rises from flooded pools, slow, grabs.
- **Crystal-grown dead** (L3-L4): zombies with crystal shards through them; shards break off as projectiles.
- **Boss: Foreman Rook, the Motherlode** (L4): the foreman fused with the geode heart, crystal limbs; phases: crystal
  spikes from the floor, collapsing the ceiling (cave-in telegraphs), calling the night shift. Reward: Rook's blasting
  log / a key to the sealed east portal (opens a shortcut back to L0).

## Follow-ups (not in this art pass)
- Map wiring (`mines.mjs` networks, room, `CONFIG.props`, furniture/floor sets, `InteractableRegistry` defs for the
  `mine-links` / `mine-entrances` frames), placing the shipped sheets (assetUsage).
- Sounds: mine ambience bed, dripping water, cage bell / hoist winding, distant blasting, creaking timbers, cart rumble.
- Enemies and the boss (character-sprite-generator).
- New ground terrain (a flooded/wet mine floor) needs a gid in the ground block (1001-4160), outside this area's
  reserved block, so this pass used object-sheet pools/decals instead.
