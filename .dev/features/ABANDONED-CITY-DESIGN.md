# Abandoned City — Design (concept)

The dead city past downtown. Downtown (Town Center) keeps its one- and two-storey storefronts; past it
the blocks get taller and emptier: brick walk-ups with fire escapes, a bank, an office tower snapped off
mid-height, a parking garage, and **Hollis Food King**, the big supermarket the town ran to for
supplies in the first week. Art is built (see the TODO entry's art result); nothing is placed yet. Maps
are generated, so the area becomes new rooms appended to the end of `CONFIG.rooms`.

## Lore
- The evacuation route ran through here. Buses were sent to pick people up at the stops and never left:
  the street is jammed with abandoned city buses, a box truck jack-knifed across a lane, one bus on its side.
- Food King was the last place handing out food. The National Guard ran a ration line in the parking lot,
  then the doors were boarded from the inside and the shelves stripped. The back storeroom was sealed
  by the store manager's crew and is the one place left with stock.
- **Clues to place:** a ration-line roster in the cart corral, the manager's note on the storeroom door
  ("WE'RE IN THE BACK, DON'T OPEN"), a bank teller's log of withdrawals stopping mid-day.

## Layout (overworld rooms)
| Zone | What is there | Reused art | New art |
|---|---|---|---|
| Supermarket lot | Food King (13x7, loading dock wing east, rooftop sign, boarded glass front), cart corrals, loose carts, Guard barricades, parking meters | `street-props` carts / lamp posts / dumpsters, `barriers`, `military` sandbags, `decals` | `buildings-city-grocery`, `city-street-props` |
| City blocks | Brick walk-ups with fire escapes, corner shop with a turret, bank with a portico, office tower stub, parking garage with its ramp, a shelled block | `buildings-shops`, `buildings-concrete`, `ruins`, `ruin-props` rubble | `buildings-city-blocks` |
| The avenue | Wide paved road, bus wrecks, a box truck, traffic lights (dead, bent, down), cobra streetlights, subway stairs, planters, bollards | `street-props` news boxes / hydrants / bus shelter / payphones, `barriers` jersey barriers, `vehicles` police cruiser / ambulance | `city-vehicles`, `city-street-props` |

Ground: `paved-road`, `sidewalk`, `concrete-floor` lots, `ash` around burnt blocks. No new ground.

## Buildings (silhouettes, not boxes)
- **Supermarket** 13x7: glass-fronted sales wings set back behind a four-storey sign tower over the entrance, a set-back loading-dock
  wing with dock doors and bumpers, a long glass front (boarded in the abandoned variants), roof AC units.
- **Walk-up apartments** 6x4 h4: tall brick tenement with stacked fire-escape landings and ladders, a
  lower rear wing, a water tank. A shelled twin has its corner blown open.
- **Corner shop** 5x5: an L of two-storey shops round a three-storey corner turret with a mansard cap.
- **Bank** 6x4: limestone, a pedimented columned portico, a vault-heavy plinth.
- **Office tower stub** 6x6: a one-storey podium, a set-back five-storey glass-band tower whose top is blown off.
- **Parking garage** 7x5 h3: open decks between slab bands, a ramp climbing the south face, a stair tower.

Heights above 3 storeys use the generator's opt-in `max_height`; ramps use the opt-in `ramp` part.

## Interiors
| Building | Floor plan | Walls | Furniture |
|---|---|---|---|
| Supermarket | Sales floor: rows of aisle gondolas (stocked / sparse / looted / toppled), checkout lanes along the front, freezer island and wall freezers, produce bins, deli counter; back storeroom through a door | `drywall-commercial` (store), `corrugated` (storeroom), `glass` partition at the deli | `grocery-props`, `retail-props` gondolas / drink coolers / stock racks, `street-props` carts, `warehouse-props` pallets / racks / pallet jack, `diner-props` freezer shelving |
| Apartments | Stair hall plus two flats per floor (MULTI-LEVEL later) | `wallpaper`, `drywall-painted` | `house-furniture`, `ruin-props` husks |
| Corner shop / bank / office | Shop floor; bank lobby with teller counter and vault; office cubicles | `drywall-commercial`, `stone` (vault) | `retail-props` cubicles / copier / water cooler, `command-props` safe, `station-furniture` cabinets |
| Parking garage | Facade only (no interior) | — | — |

Floors: `vinyl-checker` / `vinyl-plain` + `storefront-floor-decals`, `freezer-floor` in the freezer aisle,
`concrete-floor` + `warehouse-floor-decals` in the storeroom.

## Enemies (proposed, concept only)
- **Shoppers**: standard walkers in coats and aprons, clumped round the checkout lanes.
- **Stock-boy runners**: fast sprinters in red vests that burst out of the storeroom.
- **Bus crawlers**: legless zombies under the bus wrecks (ambush idle).
- **Riot Guard**: armoured National Guard zombie with a riot shield, blocks frontal shots.

## Boss (proposed)
**The Manager**: a bloated brute in a torn red vest who sealed himself in the storeroom with the stock,
fought among the pallet racks. He hurls cans and shoves loaded shopping-cart trains down the aisles
(telegraphed lane charges), and a freezer-burst slam leaves slick floor. Defeat opens the storeroom stash.

## Follow-ups
- Wiring (map generator): rooms, `rooms[].art`, `CONFIG.props`, `CONFIG.furnitureSets.grocery`.
- Sounds: flickering fluorescent buzz, freezer hum, shopping-cart rattle, bus door hiss, wind in the garage.
- Civilian car wrecks belong to the "Add car wrecks with lootable trunks" task, not here.
