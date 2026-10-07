# Airport & Military Airfield — Design (concept)

A civilian regional airport whose far side was taken over as a military airfield in the last days:
the airfield's fenced gate is the **way into the military base** (Fort Ridgeway). An optional fork off
the abandoned city / industrial edge. Art is built (see the TODO entry's art result); nothing is
placed. Rooms append to the end of `CONFIG.rooms` (`tools/seed-map-generator/lib/config.mjs`).

## Lore
- **Hollis County Regional Airport**, 1989. The last flights out were grounded by a no-fly order; a
  commuter jet broke up on the runway trying to leave anyway. The Army moved onto the north apron,
  fenced it off from the terminal and flew the base's evacuation from the hangars — until the
  helicopters stopped coming back.
- **Clues:** the tower's last flight-strip board ("all traffic hold — Ridgeway priority"), a
  manifest of sealed crates bound from the base lab, the MP gate log of who was let in.

## Layout (overworld rooms)
| Zone | What is there | New art | Reused art |
|---|---|---|---|
| Landside | Parking lot, curbside drop-off canopy, the terminal (curved glass rotunda, barrel-vault hall, stepped wings) | `buildings-airport` terminal + curb canopy | `vehicles`, `street-props`, `barriers` |
| Apron | Gate stands with jet bridges, a parked commuter jet nose-in, baggage tugs and carts, stair trucks, fuel bowser, apron markings | `airfield-aircraft`, `airfield-props`, `airfield-decals` | `junk`, `industrial-props` drums |
| Runway | One long runway (edge lights, threshold piano keys, numbers), the wrecked airliner in three broken sections, a skid scar, scattered debris, windsock, beacon | `airfield-decals`, aircraft wreck sections + debris | `ruin-props` rubble, `decals` scorch |
| Control tower | Tapered concrete shaft, flared glass cab, ops base building; ASR radar on its pedestal nearby | `buildings-airport` tower, radar prop | — |
| Military airfield | Barrel-vault maintenance hangar, arched Butler hangar, hardened aircraft shelter, fuel farm (tanks, pump stand, bladders), helicopters and jets on the pad, bomb / ammo trailers | `buildings-airfield`, aircraft, `airfield-props` | `military` sandbags / tents / humvees / tanks, `quonset-props` crates |
| **Base gate** | The airfield gatehouse with its sign pylon; serpentine of jersey barriers, anti-ram wedges, dragon's teeth, sandbag guard posts, a lowered boom — the road on north into the base | `buildings-airfield` gatehouse, gate props | `barriers` boom gates / jersey, `military` sandbag runs / concertina, `chain-link-fence`, `buildings-guardshacks` |

Ground: existing asphalt / concrete / dead grass; runway & taxiway paint are collider-less object
decals (`airfield-decals`, tile-exact, laid on `ground-decor`), so no new ground material.

## Interiors
| Building | Floor plan | Walls | Furniture |
|---|---|---|---|
| Terminal | Check-in hall (counters, queue stanchions), security (X-ray belt, walk-through detector), departure lounge (seat rows), baggage claim (carousel) | `drywall-commercial`, `glass` partitions | `airport-props`; `clinic-props` waiting chairs, `lab-entrance-props` stanchions / luggage piles, `retail-props` gondolas (duty free) |
| Control tower cab | One glass room: a ring of ATC consoles, radar scopes, the light gun, flight-strip board | `glass` + `military-block` | `airport-props` consoles; `comms-props` racks |
| Barrel / arched hangar | One big bay: a jet or helicopter on jacks, engine on its stand, tool carts, parts racks | `corrugated` / `quonset-olive` | `airport-props` engine stand / jacks; `garage-props`, `warehouse-props`, `armory-props` |
| Hardened shelter | Bare concrete bay, bomb carts, a crashed-in jet | `bunker-concrete` | `airport-props` bomb trailer; `armory-props` |
| Gatehouse | MP desk, gate log, weapons rack, holding cell corner | `military-block` | `bunker-l1-props` guard desk, `armory-props`, `police-props` cell bunk |

No new wall or floor material: every interior reuses an existing one.

## Enemies (proposed, concept only)
- **Ground-crew zombies**: hi-vis vests, ear defenders; shamblers in packs round the apron.
- **Passenger / flight-attendant zombies**: clusters in the lounge and the airliner wreck.
- **Pilot zombies**: flight suits; sprinters, often crawling out of cockpits.
- **MP zombies** at the gate: helmets and vests, high HP, slow — the base's last line.

## Boss (proposed)
**Major Halloran, "the Burnt Pilot"**: a charred brute fused into a flight suit, dragging his
parachute harness and a snapped rotor blade (sweeping melee), fought in the barrel-vault hangar. He
charges the length of the bay like a taxiing jet (telegraphed lane) and kicks fuel drums that burst
into puddles the arena's sparks ignite. His defeat drops the gatehouse key: the way into the base.

## Follow-ups
- Wiring (map generator): rooms, `rooms[].art` for both building sheets, `CONFIG.props` for apron /
  runway / gate props, decal runs for runway paint, `CONFIG.furnitureSets` for the five interiors.
- Sounds: wind on the windsock, distant rotor thump, tower radio static, hangar door groan.
- Mechanics later: the gatehouse key / locked base gate, a runway beacon that blinks (animation).
