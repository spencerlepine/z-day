3. Add road/paths around the map, and connecting "areas", real transitions
4. Add props/world objects to the biomes (w/ prop blend)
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

Layers
  1. [DONE] Terrain - bare bones ground tiles flat
  2. Biome
    - Boime Ground [DONE] - sand, dirt, gravel, rivers, ponds, ...
    - Biome Depth [TODO] - cliffs, ledges, etc -> /home/spenlep/workplace/z-day/V2-DEPTH.md
    - Boime Props [TODO] -  trees, bushes, rocks, locks, ferns, ...
    - Biome Paths [TODO] - dirt/gravel path, road, rail-road, etc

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