# Shipping Port — Harbor District

A city port on the ocean border: a fenced container terminal along the quay, dockside warehouses and
truck sheds behind it, and a customs gate onto the road. It's an optional fork off downtown, between
the industrial zone and the ocean. Concept only: the art is built (see the TODO entry's art result),
nothing is placed yet. Maps are generated, so the area becomes new rooms appended to the end of
`CONFIG.rooms` in `tools/seed-map-generator/lib/config.mjs`.

## Lore
- **Port of Hollis Bay**, 1989. Freighters were still being worked when the outbreak reached the
  coast. The Coast Guard ordered a quarantine, the cranes were locked and the gates chained. The
  dock crews barricaded themselves in the transit sheds, and the containers in the yard became a maze.
- **Clues to place:** the harbor master's last log (a ship turned away, "cargo moving inside"), a
  customs seizure list naming crates of lab glassware bound for the military base, and quarantine
  notices on the gates.

## Layout (overworld rooms)
| Zone | What is there | Reused art | New art |
|---|---|---|---|
| Quay | The water's edge (ocean border), a line of gantry cranes on rails, bollards and cleats, hawser coils, anchor chain, beached buoys, flood-light masts | `shore-props` piers / dock planks, `dock-props` rope coil, `industrial-props` containers | `port-yard-props` |
| Container yard | Container stacks 1-3 high laid out as walls: a maze with dead ends, a few open containers as loot pockets, reefers, rusted and crushed boxes | containers, forklifts (`warehouse-props`), pallets, drums | `port-yard-props` stacks / open / reefer / crushed |
| Warehouse row | Transit sheds, an old brick bonded warehouse, a cold store, truck sheds | `chain-link-fence`, `barriers` boom gates, `street-props` dumpsters / lamp posts | `buildings-port-warehouses`, `buildings-port-garages` |
| Gate | A customs shed and the harbor master's office by a boom-gated entrance, a chain-link perimeter | boom gates, jersey barriers, `military` sandbags | customs shed / harbor master's office buildings |

Ground: paved-road / concrete lots, the existing water tiles along the north or east edge.

## Interiors
| Building | Floor plan | Walls | Furniture |
|---|---|---|---|
| Transit shed | A long hall: conveyor lines with turntable corners, rack aisles, a dock-door strip with levelers | `corrugated` | `port-props` conveyors / roller lines / racks north-south, `factory-props` conveyors east-west, `warehouse-props` racks / forklift / pallet jack, export crates, sack and drum pallets, charger, bollards |
| Bonded warehouse (brick) | Two-storey stores, racks and crate stacks, a cage office (MULTI-LEVEL later) | `cinderblock` / `corrugated` | racks, crate stacks, cable reels, hand trucks |
| Cold store | Freezer aisles of frosted shelving | `clinical` / `corrugated` | `diner-props` freezer shelving, sack pallets |
| Truck shed (big garage) | Two or three bays, a parts corner | `stud-plywood` / `corrugated` | `garage-props` (lift, tool chest, shelving), `warehouse-props` forklift husks, charger |
| Customs shed | Counter, inspection tables, baggage lockers, a seizure cage | `drywall` / `military-block` | customs tables, baggage locker banks, dispatch desk, `station-furniture` filing cabinets / chairs |
| Harbor master's office | One room plus a radio corner | `wood-panel` | dispatch desk, `comms-props` radio rack, `station-furniture` cabinets |

No new wall or floor material is needed: `corrugated` already covers sheet-metal sheds.

## Enemies (proposed, concept only)
- **Dockworker zombies**: hi-vis vests and hard hats. Standard shamblers and sprinters reskinned.
- **Drowned zombies** that climb up out of the water at the quay edge: slow and soaked, with a grab.
- **Container lurkers**: a lurcher variant that waits in the open containers and bursts out.
- **Brute stevedore**: a brute that throws crates or drums.

## Boss (proposed)
**The Harbor Master**: a hulking brute in a torn oilskin coat with a hook hand, fought in the
crane yard. He drags a chain and anchor (sweeping melee) and shoves stacked containers over to
reshape the maze mid-fight (telegraphed falling-container hazard). His defeat unlocks the harbor
master's office and its log. A fallback for a smaller version: a sea-swollen bloater that bursts into
drowned zombies.

## Follow-ups
- Sounds (Sound Design Agent): crane chain clank, container door creak, gulls / foghorn ambience,
  water slap at the quay, conveyor motor hum (if conveyors ever animate).
- Wiring (map generator): port rooms, building `rooms[].art`, `CONFIG.props` for yard props,
  `CONFIG.furnitureSets` for each interior, container-stack maze placement. The asset-usage test
  passes only once the new sheets are referenced.
- Mechanics (later): openable container doors as loot, a stoppable conveyor, crane hazards.
