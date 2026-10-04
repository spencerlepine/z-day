## Role

You are the game developer that is going to flesh out the buildings feature in my game. I added boiler plate code  and art for the placeholder building. Now we just need to implement the game content and draw new art for different building variations.


I built boilerplate grayscale building shapes for my game:
/home/spenlep/workplace/z-day/src/assets/sprites/tiles/objects/static/building-and-door.json
/home/spenlep/workplace/z-day/src/assets/sprites/tiles/objects/static/16x16-building-and-door.png

These get imported into my game in this tool: /home/spenlep/workplace/z-day/tools/seed-map-generator

## Background

I want to generate actual art spritesheets for the buildings, and import the different buildings in different biomes.

Maybe we should create a tool that will provide solid foundation and allow us to quickly spin up new building types?
/home/spenlep/workplace/z-day/tools/* (see existing tools like "outdoor-wall-generator", "object-tile-generator", and "character-sprite-generator" 
/home/spenlep/workplace/z-day/tools/outdoor-building-generator (NEW)

Create "outdoor-building-generator"?

Part of this is generating the pixel art. But I feel like for the buildings we might need some 3-D modeling. I already built a robust 3d modelling tool that you can fork/reference: "tools/character-sprite-generator".
The square buildings are really easy to implement and we can just build on the boiler plate square building. But for buildings that need a little more variation in the shape we might need a 3-D model it a little bit. One example would be a house with a little side shed to it, there's a main piece and then there's an extension piece and those are two different cube shape shapes. Another example would be the broken and partially smashed concrete building buildings. There needs to be chunks taken out of the building and needs to look realistic. The other important thing for the 3-D modeling is generating rotations of buildings. Small and medium buildings can have rotations (south facing, east/west, north facing). 

I think the real challenge in this task is getting this 3-D modeling working and generating all these mock ups. I think we should take an iterative approach and start with the easiest building buildings and then work our way up. That way we work out the kinks and get it the tool built piece by piece with smaller buildings looking good first.

Some of the buildings can get pretty complex in the art style too with different materials and textures. For example, example brick building is pretty easy, but a log cabin might have logged in a green roof and different things.

## Guidelines

Don't git stage or commit anything.
Don't run full map generation build - other AI agents are editing the map generation too, so we try to run a full build it might break.

We're only concerned about OUTDOOR buildings and exteriors. We don't care about indoor rooms yet.

Note, don't delete template building, maybe move it into "outdoor-building-generator" tool.

This design document serves as the master checklist for buildings to add. We mark it [TODO], [ART-IN-PROGRESS], [PENDING-APPROVAL], [IMPLEMENTATION-IN-PROGRESS], and [DONE]. See the "Checklist" section

Do not worry about stairs. The player cannot climb or scale these buildings. They only walk through door ways, otherwise, no interaction.

## Task / Step-by-Step

Prequisite:
  - Biuld the tool, get the pipeline flesh out

Usage:
Input) Human provides ONE single building type high-level, and we run this workflow:
Phase 1) generate all the mockups .png and show me
Phase 2) sign-off, and iterate and small fixes based on feedback
Phase 3) approved, generate all the sprite sheets
Phase 4) import them into the game assets/ folder, get them wired up
Phase 5) Integrate the new buildings in our world, update map gen tool: tools/seed-map-generator
Phase 6) Mark the item DONE on the checklist

Don't worry about plate testing this and verifying. If I approve all of the markup, that is enough. We should be generating the mock up and the proof of concepts to test all the cases. We don't need to verify and test the endgame stuff because that's more expensive, and harder to find buildings in the real map.

## Checklist

Each building line carries suggested specs. Adjust them at mockup sign-off (Phase 2), then treat them as the spec.

- `WxD`: ground footprint in tiles (width x depth), i.e. the cells the collider covers. For a rotated facing (east/west), swap W and D.
- `h1`-`h3`: front-wall height in tiles (3 max, see Notes). The roof is drawn above the footprint.
- `enter`: the door is a real doorway that map gen links to a child room. Interiors are out of scope; only the door cell and the link are needed.
- `facade`: door art only, the whole footprint is solid.
- `area`: where map gen places it. It names existing chunks and area types in `tools/seed-map-generator/lib/vocabulary.mjs` (`Region`, `AreaType`) and config chunk names. Plot areas with no chunk yet (farm, cemetery, military base, trailer park) say `(no area yet)`. Build the art anyway, and in Phase 5 place it in the closest existing area or leave a TODO.
- Facings: small/medium buildings get 4 facings (S, E, W, N) unless noted.
- Paired world objects (props placed next to a building) are tracked in `.dev/TILE-IDEAS.md`, not here.

**Woods**
- [TODO] Log cabins (3 variations, then 4 directions of each variation): `4x3`, `h1`-`h2`, `enter`, area: Region.FOREST (`forest` / `forest_path` clearings, Pinewood Trail)
  -> Just the cabin
  -> Cabin with little side shed (two-box shape, the first 3D-model test)
- [TODO] Ranger station / hunting cabin: `4x3`, `h2`, `enter`, area: Pinewood Trail, `forest_path` trailheads
- [TODO] Outhouse: `1x1` footprint (1x2 sprite), `h1`, `facade` (door art, too small to enter), area: next to cabins and farms
- [TODO] Survivor scrap shanty: tarp, plywood and corrugated metal ("someone was here" story), 2 variations: `3x2`, `h1`, `enter`, area: forest clearings, Region.SWAMP, edges of `town`

**Suburbs**
- [TODO] Human Home: area: Residential South (`town`)
  - 1 simple rectanglur variation: `5x4`, `h1` (1-story) and `h2` (2-story), `enter`
    - 3 color variations
    - 1 mostly intact variation
    - 2 abandon variations
    - 1 burnt variations
  - 3 layout variations (different shapes, not just a box, e.g. L-shape, T-shape, main + wing): `6x5` max, `h1`-`h2`, `enter`
    - 3 color variations
    - 1 mostly intact variation
    - 2 abandon variations
    - 1 burnt variations
  - Add-on pieces shared by all homes: front porch, attached garage, chimney
- [TODO] Mobile home / trailer, single-wide ('90s): `6x2`, `h1` (2 tall max), `enter`. Variants: intact, rusted, tipped over (tipped = `facade`). Area: Residential South, woods edges (trailer park: no area yet)
- [TODO] Detached garage: 1-car `3x3`, 2-car `5x3`, `h1`, roll-up door closed = `facade`, open = `enter`, area: Residential South, next to homes
- [TODO] Small church / chapel, gothic, short steeple: `5x6`, `h2` (steeple reaches `h3`), `enter`, area: Residential South edge
- [TODO] Mausoleum / crypt, gothic: `3x3`, `h1`-`h2`, sealed = `facade`, 1 open variant = `enter`, area: next to the church (cemetery: no area yet)
- [TODO] Sheds (2x2, small, different rotations): `2x2`, `h1`, `facade`, area: Residential South, woods, farm
  - Abondon type
  - Urban type
  - Wooden type
  - Small door, but no real entrance for the player (too small)

**Downtown (90s Americana)**
- [TODO] Small business (shop/store/office): one storefront base `4x3` / `6x3`, `h1`-`h2`, `enter`, area: Region.DOWNTOWN `town` chunks
  -> some variations, things that appear in american downtown area, resturaunt
  -> Skins on the storefront base: video rental, arcade, pawn shop, liquor store, laundromat, pharmacy, office
- [TODO] Diner (chrome, neon sign): `6x3`, `h1`, `enter`, area: Region.DOWNTOWN, roadside on chunk-link roads
- [TODO] Motel strip: room row `8x3`, `h1`, a row of doors (1 `enter`, rest `facade`), plus an office unit `3x3` `h1` `enter`, area: Region.DOWNTOWN roadside
- [TODO] Gun shop / sporting goods (high-value loot landmark, 1 per downtown chunk max): `4x3`, `h1`, `enter`, area: Region.DOWNTOWN `town`
- [TODO] Small police station: `6x4`, `h2`, `enter`, area: Region.DOWNTOWN `town`
- [TODO] Fire station with bay doors: `6x4`, `h2`, `enter` (bays + side door), area: Region.DOWNTOWN `town`
- [TODO] Small medical clinic (stands in for the hospital): `6x4`, `h1`-`h2`, `enter`, area: Region.DOWNTOWN `town`
- [TODO] Newsstand / kiosk: `1x1` or `2x1`, `h1`, `facade`, area: Region.DOWNTOWN path edges
- [TODO] Gas station (split into separate pieces, map gen assembles them):
  - Kiosk / convenience store: `4x3`, `h1`, `enter`
  - Canopy: `6x4` roof on 4 posts. Walk-under: only the posts collide, and the roof draws on a layer above the player
  - Pumps, price sign: world objects, see TILE-IDEAS.md
  - area: Region.DOWNTOWN roadside, chunk-link roads
- [TODO] Concreate buildings: area: The Dead Zone, Outskirts East (shelled chunks), Region.DOWNTOWN
  - Many variations, needs to look like warsaw war-torn city, make buildings blown up and just the concrete/rebar sticking out
  - Some intact, some broken
  - Some of them are mostly intact and player can enter then (`enter`; broken ones are `facade`)
  - Small `4x3`, medium `6x4`, `h2`-`h3` (large = follow-up task, see Notes)
  - A mostly flat variation where it's just leftover building foundation/walls (`h1`, partly walkable inside the walls)

**Industrial / power plant**
- [TODO] Medum Warehouse / Garages: `6x4`, `h2`, `enter` (roll-up door + side door), area: Industrial Zone, Factory Grounds, Warehouse District
  - mostly metal industrial looking
  - Variations in size in color
- [TODO] Auto repair shop, storefront with an open bay: `6x3`, `h1`, `enter`, area: Industrial Zone, Region.DOWNTOWN edges
- [TODO] Pump house / small substation building (start of the sludge pipeline): `3x3`, `h1`, `facade`, area: Industrial Zone, Factory Grounds, Region.SWAMP edge

**Farm** (area: `field` chunks, Southern Fields; farm: no area yet)
- [TODO] Barn, red and weathered: small `5x4` `h2`, medium `6x5` `h3`, `enter` (big double doors)
- [TODO] Greenhouse, intact and shattered glass: `4x3`, `h1`, `enter`
- [TODO] Grain silo / water tower stub (cut off at 3 tall): `2x2`, `h3`, `facade`, 1 facing (round)

**Swamp**
- [TODO] Abandoned boathouse: `4x3`, `h1`, `enter` from the land side, sits on the water edge, area: Region.SWAMP, lake shores (`river` chunks)

**Military base** (area: checkpoint chunks 002/006/010, The Dead Zone, Outskirts East, Factory Grounds; military base: no area yet)
- [TODO] Concrete military bunkers (small and medium, no doors!): small `3x3`, medium `5x3`, `h1`, `facade`
- [TODO] Bunker with blast door: `4x3`, `h1`, `enter`
- [TODO] Quonset hut, half-cylinder (needs the 3D tool, a second-tier shape test): `4x6`, `h2`, `enter`
- [TODO] Guard shack / checkpoint booth with a gate-arm slot: `2x2`, `h1`, `facade` (too small to enter). The gate arm is a world object
- [TODO] Barracks, single-story: `8x3`, `h1`, `enter`
- [TODO] Motor pool garage with open bays: `6x4`, `h2`, `enter`
- [TODO] Radio shack / comms hut with antenna stub: `3x3`, `h1`, `enter`
- [TODO] Lab surface entrance building (the way into the underground lab): `4x4`, `h2`, `enter` (links to the lab once it exists)
- [TODO] Ventilation-shaft housing: `2x2`, `h1`, `facade`

**Cross-cutting variant layers** (built once in the tool and reused on any building, not per-building art)
- [TODO] Door states: closed, open, broken off, boarded
- [TODO] Roof types: gable shingle, flat tar with AC units, corrugated tin, mossy/green (log cabin)
- [TODO] Rain weathering: water streaks, rust drips, moss on the north side
- [TODO] Graffiti overlay
- [TODO] Survivor-fortified: boarded windows, scrap barricades, "SOS" or blood symbols painted on walls (plot clues)
- [TODO] Collapsed roof: roof caved in, walls standing (distinct from burnt)

## Notes

When were creating the Sprite arc for given building? I think we could break it up into phases, like
1) get the wall texture built, basic shape of it
2) add overlay additives like windows (variations of windows), boarded windows, small holes, medium holes, empty door frames, tiny signs hanging, moss
  -> I think for the overlay elements that will be reusable for most buildings. We might need a couple variations of the windows, but otherwise I think we can share most of it.
3) different styles of that buliding (burnt, abandon, etc..)

---

Different height buildings.

We can add different height buildings from 1 tile high to 3 tiles high. If the buildings are too high and greater than three, it'll start to take up a lot of of the endgame screen, and the player can walk behind these building. If the buildings are too tall, it kind of breaks the illusion of the game and there's too much to see even if the building is far below us. That way I'm gonna keep it three tiles max. Most buildings will be 1 and 2 tall. Since it's a three tile max, this will even apply for the abandoned city buildings. When we build those concrete things in the broken smashed buildings, they won't be super tall. But it still needs to give us the feel like we're in a city. But for the sake of this 2-D game in the perspective, top down, the buildings won't actually be super tall.

---

This will focus on small and medium size buildings. Don't worry about large buildings like hospital or warehouse.. The tool can be extended to support those, but that's a follow up task.