# Z-Day: missing map areas (v2 generator)

Source plan: `.dev/WORLD.md` (+ `.dev/AREA-IDEAS.md`)
Generator: `tools/seed-map-generator-v2` — areas live in `lib/config/areas.ts`, indoor rooms in `lib/config/indoors.ts`

Legend: `[x]` = done, `[ ]` = to do

## Current state

`AREAS` holds 10 placeholders (`001_overworld` … `010_overworld`), each 100x100 tiles. Only `001_overworld` has a real name ("Log Cabin", pinned at the world origin). `002`–`010` are "Area 2" … "Area 10". `lib/layout.ts` sprawls them out from the earlier ones.

`lib/config/indoors.ts` already names some rooms by their overworld id, and those ids are tied to the placeholders:
- `001`: Log Cabin (+ bedroom, cellar, pantry, cellar tunnel)
- `003`: Farmhouse (+ kitchen, study, tool shed, attic)
- `004`: Sewer Entrance → Outflow
- `006`: Bunker Entrance → Level 3 / Reactor
- `009`: Shack

When renaming, carry the indoor `door:` ids along with the area.

The v1 generator (`tools/seed-map-generator`, `src/assets/maps/`) has 17 overworld maps (`001`–`017`), but no per-area names to port in code. Treat v1 as layout inspiration only.

## Plan

**Step 1 (do now):** replace the generic "Area N" entries with REAL named areas so they appear on the board. Size and position don't matter yet.

**Step 2 (later):** position each area on a biome whose terrain matches its buildings and props. Biomes are generated first, then each area is placed inside the open space a matching biome gives it. Areas can be spread far apart. Do not hard-code borders, because the biome transitions have to stay natural.

The "Fits biome" column below is the step-2 placement hint. Biomes marked **(missing)** are not built yet, see the biome checklist. Until they exist, place the area in the closest existing biome (plains, forest, desert, swamp, lake).

## Area checklist

### Wilderness / start
- [x] Log Cabin / Player Mini-Bunker (world spawn) — `001_overworld`, already named. Fits: forest. Art: `cabins`.
- [x] Secret mini mineshaft — Fits: forest or mountain. Art: `mines`, `mine-props`. — **named: `011_overworld`**
- [x] Indiana Jones temple (deep forest easter egg) — Fits: dense forest (missing). **No temple art** (no sheet matches). Use `ruin-props`, `outdoor-walls-stone`, or draw new. — **named: `012_overworld (as 'Hidden Temple')`**
- [x] Stone ruins (mysterious) — Fits: forest, plains. Art: `ruin-props`, `outdoor-walls-stone`. — **named: `002_overworld`**
- [x] Ranger station — Fits: forest, taiga (missing). Art: `ranger`, `woods-props`. Not in WORLD.md, but art exists and is unused. — **named: `013_overworld`**

### Farm / rural
- [x] Farm / barn (rename the existing Farmhouse area, `003`) — Fits: plains, meadow (missing). Art: `barns`, `silos`, `sheds`, `homes`, `barn-props`, `farmhouse-furniture`. — **named: `003_overworld (renamed 'Farm')`**
- [x] Abandoned farm — same as above, damaged variants. Art: `silos` abandoned variants. — **named: `014_overworld`**
- [x] Hedge maze — Fits: plains, meadow. Art: `outdoor-walls-hedge`. — **named: `015_overworld`**
- [x] Greenhouse / botanical garden + mutant plant lab — Fits: forest, swamp. Art: `botanical`, `greenhouses`, `botanical-props`, `botanical-decals`, `greenhouse-props`. — **named: `016_overworld (as 'Botanical Gardens')`**
- [x] Prison (dirt road in, full fence, needs wire cutter) — Fits: plains, scrubland (missing). Art: `police`, `guardshacks`, `fences`. Only `police-props` mentions prison. No cell block art. — **named: `017_overworld`**
- [x] Asylum — Fits: forest, urban (missing). **No asylum art.** Closest are `clinics`, `churches` and `medical-props`. — **named: `018_overworld`**

### Spooky
- [x] Graveyard + Haunted House / Gothic Church — Fits: dead forest (missing). Art: `cemetery`, `mausoleums`, `churches`, `haunted-church`, `haunted-church-props`, `haunted-crypt-props`. — **named: `019_overworld (as 'Graveyard')`**

### Rail / industrial
- [x] Train station / train yard + railroad — Fits: plains, forest (rail runs through the map). Art: `train-station`, `train-cars`, `train-props`, ground `rail-road`. — **named: `007_overworld (as 'Train Yard')`**
- [x] Radio tower / broadcast station — Fits: forest, mountain. Art: `broadcast`, `radio`, `radio-towers`, `broadcast-props`, `broadcast-yard-props`. — **named: `010_overworld (as 'Radio Tower')`**
- [x] Abandoned nuclear power plant — Fits: plains, lake. Art: `power-plant-props`, `factory-props`, `industrial-props`, ground `radioactive-sludge`. — **named: `020_overworld`**
- [x] Construction zone (unfinished building, equipment) — Fits: urban (missing). **No construction or scaffold art found.** Use `industrial-props`, `barriers`, `vehicles`. — **named: `021_overworld`**
- [x] Industrial wasteland (factory, smokestacks) — Fits: urban, ashland (missing). Art: `factory-props`, `industrial-props`, `warehouses`, `concrete`, `utility-props`. — **named: `022_overworld`**
- [x] Warehouses / garages / semi-trucks — Fits: urban. Art: `warehouses`, `garages`, `autoshops`, `vehicles`, `warehouse-props`. — **named: `023_overworld (as 'Warehouse District')`**
- [x] Junkyard / scrapyard — Fits: urban. Art: `junk`, `vehicles`, `yard-props`, `shanties`. — **named: `009_overworld (renamed 'Junkyard'; keeps the Shack room)`**
- [x] Oil field / refinery — Fits: desert, scrubland (missing). **No oil derrick or refinery art found.** Use `industrial-props`, `utility-props`, `pumphouses`. — **named: `024_overworld (as 'Oil Field')`**

### Dry / mining / western
- [x] Mines / quarry + mineshaft network (Miner boss) — Fits: badlands (missing), mountain. Art: `mines`, `mine-props`, `mine-yard-props`, `mine-camp-props`, `mine-workings-props`, `mine-blasting-props`, `mine-deep-props`, `mine-stone` floor. — **named: `025_overworld (as 'Quarry Mines')`**
- [x] Western town / ghost town — Fits: badlands, desert. Art: `shops`, `shanties`, `motels`, `diners`, `outdoor-walls-sandstone`. Check for western-specific buildings. — **named: `008_overworld (as 'Western Town')`**
- [x] Glacier / ice cave system — Fits: rocky/snow (missing). **No dedicated ice cave art.** Ground `snow` and `ledges-snow` exist. — **named: `026_overworld (as 'Glacier Caves')`**
- [x] Rock cave system (random mountain entrances) — Fits: stone, deep mountain (missing). Art: `indoor-ledges-mine-rock`, `indoor-ledges-tunnel-rock`. — **named: `027_overworld (as 'Rock Caves')`**

### Military
- [x] Military base / bunker entrances — Fits: mountain pass (missing). Art: `bunkers`, `blast-bunkers`, `bunker-props`, `bunker-l1-props`, ground `concrete-military`. A bunker area already exists as `006`. — **named: `006_overworld (renamed 'Military Base'; keeps the Bunker rooms)`**
- [x] Military barracks / downtown base — Fits: mountain pass. Art: `barracks`, `guardshacks`, `quonsets`, `armory-props`, `command-props`. — **named: `028_overworld (as 'Military Barracks')`**
- [x] Military motorpool — Fits: mountain pass. Art: `motorpools`, `vehicles`. — **named: `029_overworld (as 'Motorpool')`**
- [x] Military airfield (connects to civilian airport, gated off) — Fits: plains. Art: `airfield`, `airfield-props`, `airfield-aircraft`, `airfield-decals`. — **named: `030_overworld`**
- [x] Radar domes / satellite dishes — Fits: mountain. Radar props exist in `airfield-props` and `airport-props`; check for domes and dishes. `broadcast-yard-props` has a satellite match. — **named: `031_overworld (as 'Radar Domes')`**
- [ ] Underground lab entrance / brain hub lair — inside the bunker network. Art: `lab`, `lab-entrance-props`, `lab-l3-props`, `boss-lair-props`, ground `biomass-flesh`, `infection-floor-decals`.
- [ ] Bunker network (extensive underground facility) — mostly indoor rooms, see `indoors.ts`. Art: `bunker-*` and `indoor-rooms-bunker-*`.

### Town / city
- [x] Highway road — Fits: any, as a long road. Art: `paved-road`, `roadside-signs`, `street-props`. — **named: `032_overworld (as 'Highway')`**
- [x] Highway graveyard (jammed cars) — Fits: plains, urban. Art: `vehicles`, `city-vehicles`, `junk`. — **named: `033_overworld`**
- [x] Suburbs / residential — Fits: plains, urban. Art: `homes`, `homes-2`, `garages`, `sheds`, `trailers`. — **named: `005_overworld (renamed 'Suburbs')`**
- [x] Residential downtown (Main St.: shops, grocery, restaurant, gas station) — Fits: urban. Art: `shops`, `city-grocery`, `diners`, `gas`, `gas-canopies`, `kiosks`, `gunshops`, `motels`, `firestations`, `police`. — **named: `034_overworld (as 'Downtown')`**
- [x] Hospital — Fits: urban. Art: `clinics`, `medical-props`, `clinic-props`. — **named: `035_overworld`**
- [x] Large downtown ruins (collapsed skyscraper, blast zones) — Fits: urban. Art: `city-blocks`, `concrete`, `ruin-props`, `concrete-shelled` floor. — **named: `036_overworld (as 'Downtown Ruins')`**
- [x] Gotham City town + sewers — Fits: urban. Art: `sewer-props`, `indoor-rooms-sewer-brick*`. A sewer entrance already exists as `004`. — **named: `004_overworld (renamed 'Gotham City'; keeps the Sewer rooms)`**
- [ ] Large sewer network / steampunk pipe city (Steampunk Sewer boss) — indoor-heavy, under Gotham City.
- [x] Trailer park / shanty town — Fits: desert, plains. Art: `trailers`, `shanties`, `trailer-furniture`. Not in WORLD.md, but art exists and is unused. — **named: `037_overworld (as 'Trailer Park')`**
- [x] Motel + diner roadside stop — Fits: plains, desert, highway. Art: `motels`, `motel-offices`, `diners`, `gas`. Not in WORLD.md, but art exists and is unused. — **named: `038_overworld (as 'Roadside Motel')`**
- [x] Airport airstrip + terminal (connects to military base) — Fits: plains. Art: `airport`, `airport-props`, `airfield`. — **named: `039_overworld (as 'Airport')`**

### Water / port
- [x] Shipping port / harbor / shipyard — Fits: ocean, lake shore (ocean missing). Art: `port-garages`, `port-warehouses`, `port-props`, `port-yard-props`, `dock-props`, `boathouses`, ground `dock-plank`. — **named: `040_overworld (as 'Harbor')`**
- [x] Shipping container yard — Fits: ocean shore. Art: `port-yard-props`. — **named: `041_overworld (as 'Container Yard')`**
- [x] Ocean island with a tree — Fits: ocean (missing). Art: trees, `shore-props`. — **named: `042_overworld (as 'Ocean Island')`**
- [x] Broken bridge / road (blown in half, island cut off) — Fits: lake, ocean. Art: `paved-road`, `barriers`. — **named: `043_overworld (as 'Broken Bridge')`**
- [x] Boathouses / lake dock — Fits: lake. Art: `boathouses`, `dock-props`, `shore-props`. — **named: `044_overworld (as 'Lake Docks')`**
- [x] Pump houses / water works — Fits: lake, river. Art: `pumphouses`. — **named: `045_overworld (as 'Pump House')`**

## Summary
- Step 1 done: all 45 overworld areas are named in `lib/config/areas.ts` (ids 001–010 kept for their
  indoor rooms; 011–045 are new). Two checklist entries are indoor-only and stay open as rooms work:
  underground lab / bunker network, and the large sewer network.
- Step 2 (place each area on its matching biome) is still TODO — layout still sprawls randomly.
- Placeholders to rename: `002`–`010` (9 entries). The first 9 to-dos can reuse those ids, and the rest are new entries. Existing indoor rooms: `003` Farmhouse (Farm / barn), `004` Sewer Entrance (Gotham City + sewers), `006` Bunker Entrance (Military base), `009` Shack (unassigned, pick one).

## Areas with no building art found (needs new art or a reuse call)
Indiana Jones temple, asylum, construction zone, oil field/refinery, glacier/ice cave, prison cell block, western-town-specific buildings, radar dome / satellite dish buildings (props only). These were matched by sheet and object names only, so check the sheets before you commit to drawing.

## Notes for implementer
- Area content (buildings, fences, outdoor walls, roads, chests) is step 6+ in `MAP-V2-TODO.md`. This list only gets the named areas onto the board.
- Reuse existing on-theme sprites before drawing new ones.
- Each area needs a hole-less border (trees, rock, log, wall, ledge, cliff, water, building, or a transition).
- Building art lives in `src/assets/sprites/tiles/objects/static/buildings-*.json`. Props live in the matching `*-props.json` sheets.
