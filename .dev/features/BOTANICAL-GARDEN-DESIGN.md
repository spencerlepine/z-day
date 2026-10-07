# Botanical Garden — Hollis Conservatory Gardens

A Victorian municipal botanical garden gone to seed: a glass palm house with a domed rotunda, long
curved glasshouse ranges, gravel walks between overgrown beds, a fountain court and a bandstand,
fenced off from the road by wrought iron. Concept only: the art is built (see the TODO entry's art
result), nothing is placed. Maps are generated, so the area becomes new rooms appended to the end of
`CONFIG.rooms` in `tools/seed-map-generator/lib/config.mjs` (chunk indices stay stable).

## Lore
- **Hollis Conservatory Gardens**, opened 1891, city-run since 1952. Closed "for fumigation" two
  weeks before the outbreak; the military trucks seen at the service gate were not fumigators.
- Clues to place (props only): a torn visitor map, a chained gate with a quarantine notice, a
  gardener's log about "the night shipment for the research wing".

## Layout (overworld rooms)
| Zone | What is there | Reused art | New art (`botanical-props`, `botanical-decals`) |
|---|---|---|---|
| Entrance | Brick-piered iron gate arch, ticket kiosk, visitor map board, iron perimeter fence | `fences` iron fence + gate, `street-props` lamp posts / trash cans | gate arch, map board, kiosk (building) |
| Gravel walks | `gravel-path` paths, stone-flag court, benches, urn planters, plant labels, signposts | `street-props` benches, `train-props` platform benches, `gravel-path`, `stone-flag` | urns, planters, labels, signposts, leaf litter / stepping stones / shards decals |
| Fountain court | Tiered dry fountain, statue on a plinth, sundial, clipped hedges and topiary gone shaggy | `shrubs`, `ground-cover` | fountain, birdbath, statue, sundial, hedges, topiary |
| Beds & arbors | Raised brick beds (dead / overgrown), rose arbors, trellis panels, potted dead palms | dead trees (`oak` / `swamp-trees`), `shrubs` brambles | beds, arbor, trellis, palm tubs |
| Glasshouse row | Palm house, curved ranges, gable greenhouses, potting shed, bandstand | `buildings-greenhouses` (existing gable glass / poly) | `buildings-botanical` |
| Service yard | Wheelbarrows, compost heaps, hose reels, soil sacks | `farmhouse-furniture` watering cans / clay pots, `cabin-furniture` tool board | barrows, hose reels, compost |

Ground: `grass` / `dead-grass` lawns, `gravel-path` walks, `stone-flag` courts.

## Buildings (`buildings-botanical`, outdoor-building-generator)
- **Palm house**: domed octagonal glass rotunda (new opt-in `dome` roof + `chamfer` block corners,
  lantern on top) between two lower glass wings with curved (`barrel`) roofs. Landmark, S door.
- **Curved range**: long glasshouse with a curved glass roof and a ridge vent strip, brick dwarf wall.
- **Long greenhouse**: the existing gable glass greenhouse stretched to 7x3 with a ridge vent.
- **Potting shed**: brick gardener's shed with a sloping glass lean-to on its front.
- **Bandstand**: open octagonal pavilion on a plinth, posts and an octagonal roof (new opt-in part
  `uncut`: posts stand through the cut-open band).
- **Ticket kiosk**: small octagonal booth with windows all round and an octagonal cap.
Conditions: intact, abandoned-1, abandoned-2, damaged, collapsed (glass ones get hand-placed cracked /
missing panes per condition, like `models/greenhouses/`).

## Interiors (palm house, ranges, greenhouses, potting shed)
| Building | Floor plan | Walls / floor | Furniture (`greenhouse-props` unless noted) |
|---|---|---|---|
| Palm house | Rotunda with a central tropical bed and lily pond; wings of staging benches | `glass-greenhouse` / `gravel-floor` + `greenhouse-floor-decals` | tropical bed, pond, heating pipe runs, palm tubs, hanging-basket stands, misting rig |
| Curved range / long greenhouse | Two aisles of staging benches, beds down the sides | `glass-greenhouse` / `gravel-floor` | staging benches (+ overturned / collapsed), seed-tray racks and stacks, misters, hose reels, compost bins; `farmhouse-furniture` planter rows / potting benches / watering cans / clay pots |
| Potting shed | One room: potting bench, sacks, tools | `stud-plywood` / `packed-dirt` + `floor-litter` | soil sacks, compost bins, seed trays; `farmhouse-furniture` potting bench, `cabin-furniture` tool board |
Wall decor reused: `pane_cracked`, `pane_shattered`, `pane_misted`, `vine_creep`, `hose_hanging`
(glass-greenhouse weathered twins grow algae). No new wall or floor material needed.

## Enemies (proposed, concept only)
Groundskeeper zombies (overalls, hats) and visitor shamblers; vine-tangled zombies that lie still in
overgrown beds until approached (a lurcher reskin).

## Deferred (out of scope for this pass)
**The mutant plant research lab and the plant boss are deferred**: no mutant plants, lab rooms or
boss art here. The lore hook (the "research wing" behind the palm house) is left for that task.

## Follow-ups
Map wiring (rooms, `rooms[].art`, `CONFIG.props`, `CONFIG.furnitureSets`), sounds (dripping glass,
creaking iron, wind through broken panes), the deferred lab / boss.
