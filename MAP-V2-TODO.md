```
Okay, this leads us to our next feature.

Every single "area" must have a fully closed border - no gaps. We can valid with unit tests to enforce it too, you don't need to go crazy.

It must have a hole-less border so player cannot escape. If they escape an area and walk around the raw boimes, they could escape the entire map.

We box them in with either:
transiations (existig), trees/forest (rock, log), walls, ledge, cliff, water, building

---

Now, we haven't really built out the forest feature in the game — biomes. We might need to take a step back and implement those forests too. When the forest are getting really dense, they can be fully tiled and have no gaps in them. Which could act like a border. And then another way we can have borders is like cliffs and walls, so logically the player  can't walk past it. 

Keep in mind, 

A game map must optimize for navigation, pacing, sightlines, landmarks, encounter placement and player comprehension.

A procedurally realistic mountain range might block the only route to a required quest. A river might create an impassable barrier. A realistic town layout might be tedious to navigate.

I'd add a gameplay-aware pass after terrain generation that can reshape, annotate or reject a map.


The goal is not to have complex code here. The goal is to build a playable game.
```








2. Area-internal paths between chunks: [WIP]
3. Enforce a FULL border for a given "area", it can spawn more objects as needed

---

Fix excessive roads errrywhere
Fix too many ground patches (layered patch ONTOP of ground where buildingds/areas are?)


each “area”

must have hole-less border - player cannot escape

either trees (rock, log), walls, ledge, cliff, water, building, or TRANSITION

->some paths far out, others connect closely



only “contract” is chests at that point,

-set a best guess number in the map gen tool 

-game source code imports those maps and cross-refs loot tables, throws and error if the game balance is off in unit test

-iterate/tweak map gen based on that

that’s the only way to enforce it, one of the tools needs to read actual loot tables

Interactables will never be outside the bounds of a room, the only spawn within rooms.

An "area" needs to cover the entire viewport of the player + buffer terrain gap fill is only important for the map full screen mode!

---

Layers
  1. [DONE] Terrain - bare bones ground tiles flat
  2. Biome
    - Boime Ground [DONE] - sand, dirt, gravel, rivers, ponds, ...
    - Biome Depth [DONE] - cliffs, ledges, etc -> /home/spenlep/workplace/z-day/V2-DEPTH.md
    - Biome Paths [DONE] - dirt/gravel path, road, rail-road, etc
    - Boime Props [DONE] -  trees, bushes, rocks, locks, ferns, ...
  3. Area [DONE] - roads/paths, buildings, houses, buildings w/ doors, ladders, hatches, more props like fences, chests, garbage cans (all the interactables!)
  Roads are a bridge between areas and biomes - this is the only time they connect!!
  4. Indoor [TODO] - accessible via doors/hatches, it's own room [will be flesh out later], but this doesn't get rendered on the overworld, it's it's own this, just treat it as a single "area", and has many more door transiations to other indoor areas or floor-level buiding. Indoor room can be ground level, or nested rooms can lead to attic, or basements (up and down nesting)

```
Terrain (background color)
  |_ Biomes  + logic paths (open areas/gaps, no road though)
  |_ Area
    |_ Buildings
      |_ Indoor rooms
```