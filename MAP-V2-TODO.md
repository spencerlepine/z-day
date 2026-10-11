1. Indoor rooms task, get ref art
2. Area audit - buildings, objects, indoors -> list in AREAS_MISSING.md [PROG]
3. Once We have complete biome list + area list, go back to falbe: claude --resume  e0067d1f-2ae9-4f51-b6cb-149196cc8d31
 -> Areas need to target OPEN spots on the map, clear markers like road clear markers.
 -> they'll need space for buildings and man-made structures
 -> Here's an overview of what buildings/content each area will have: AREA_MISSING.md
 -> Some areas require more space for content than others. The content could be gloved and grouped together, or it could be chunks split up around the given area. Like a forest could have a couple clusters of cabins — not one big group, and it can be integrated like within the forest, so there could be multiple clear markers throughout the world.
 -> The rain generator could come up with clear markers and then the area generator obey that with, and then dynamically place buildings  In that size. The area generator could Respect the constraints given and try to fit as many buildings as it can inside of the clear marker space.
  -> Plans it out, lays clear foundation within clear markers and roads
  -> The areas can have their own are for road/paths - But these don't always have to integrate with the actual terrain roads. Those roads could just be smaller pieces and are to like a downtown area. It doesn't have to  Then call it every time. If it's something big like a road leading to a highway, it could connect to that though.



look at current building sprites vs areas, what buildings are MISSING

---

BIOMES_MISSING - master list of what art to create
AREAS_MISSING - master list of objects + buildings + indoors to create



---


5. Enforce a FULL border for a given area, it can spawn more objects as needed
  -> the biome owns the big path gaps
  -> the "area" owns it's "border transiations" and borders, enforce no gap w/ unit tests
  each “area” must have hole-less border - player cannot escape
    -> either trees (rock, log), walls, ledge, cliff, water, building, or TRANSITION
    ->some paths far out, others connect closely
6. Build "Areas": Place buildings, place fences, outdoor walls, cabins, roads, paths
  -> They all fit WITHIN the confines of the open space provided by the biome, dynamic size
7. Add "door transiations" to outdoor buildings leading to indoor rooms - doors, hatches, ledders, stairs, etc
8. Create Indoor rooms! Wire them all together, nested indoor rooms (more "door transitions"), indoor ledges, etc..
9. Place chests/interactables everywhere (outdoor + indoor buildings)
  -> Needs fine tuning for game balancing
10. Difficulty for each map area, which hostile/enemies spawn there, which passive mobs spawn there
  -> Assign a BOSS to an overworld/room, give it dynamic valid spawn point (based on seed)
  -> Monster spawning is based on biome now?! Can have multiple types in one single "Area" if the area spans two biomes..
11. Game source code unit test
  -> Enforce valid health/food/supplies for the entire map, make sure it's logically playable (with buffer depending on tuning..)
  - only “contract” is chests at that point,
    -set a best guess number in the map gen tool 
    -game source code imports those maps and cross-refs loot tables, throws and error if the game balance is off in unit test
    -iterate/tweak map gen based on that
    -that’s the only way to enforce it, one of the tools needs to read actual loot tables

---


each “area”

must have hole-less border - player cannot escape

either trees (rock, log), walls, ledge, cliff, water, building, or TRANSITION

->some paths far out, others connect closely



only “contract” is chests at that point,

-set a best guess number in the map gen tool 

-game source code imports those maps and cross-refs loot tables, throws and error if the game balance is off in unit test

-iterate/tweak map gen based on that

that’s the only way to enforce it, one of the tools needs to read actual loot tables


---

Layers
  1. [DONE] Terrain - bare bones ground tiles flat
  2. Biome
    - Boime Ground [DONE] - sand, dirt, gravel, rivers, ponds, ...
    - Biome Depth [DONE] - cliffs, ledges, etc -> /home/spenlep/workplace/z-day/V2-DEPTH.md
    - Biome Paths [DONE] - dirt/gravel path, road, rail-road, etc
    - Boime Props [DONE] -  trees, bushes, rocks, locks, ferns, ...

  3. Area - roads/paths, buildings, houses, buildings w/ doors, ladders, hatches, more props like fences, chests, garbage cans (all the interactables!)
  Roads are a bridge between areas and biomes - this is the only time they connect!!
  4. Indoor - accessible via doors/hatches, it's own room [will be flesh out later], but this doesn't get rendered on the overworld, it's it's own this, just treat it as a single "area", and has many more door transiations to other indoor areas or floor-level buiding. Indoor room can be ground level, or nested rooms can lead to attic, or basements (up and down nesting)

Interactables will never be outside the bounds of a room, the only spawn within rooms.

An "area" needs to cover the entire viewport of the player + buffer terrain gap fill is only important for the map full screen mode!

```
Terrain (background color)
  |_ Biomes  + logic paths (open areas/gaps, no road though)
  |_ Area
    |_ Buildings
      |_ Indoor rooms
```