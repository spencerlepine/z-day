## Ideas

-> [IN PROG] Ledges: /home/ec2-user/workplace/z-day/.dev/FEATURE-OVERWORLD-HEIGHT.md
  -> /home/ec2-user/workplace/z-day/.dev/features/FEATURE-OVERWORLD-HEIGHT-4-CLIFF-IDEA.md
  -> /home/ec2-user/workplace/z-day/.dev/features/FEATURE-OVERWORLD-HEIGHT-5-WATER-DEPTH-IDEA.md
  -> Variations, sand, rocky/stone, TODO_IDEAS
    -> The main difference is the edges now, there's no grass to fray. It's just rougher transition edge with sand/sandstone itself, or little rocks. There's no fray to add or thing to blend as much..
-> [IN PROG] UI Overhaul: /home/spenlep/workplace/z-day/.dev/features/FEATURE-UI-OVERHAUL-BRAINSTORM-TODO.md


**P0 (must-have)**
-> [TODO] Forest & Border Ledges
  -> re-use the existing ledge sprites, and integrate this in the map generation
  -> on the edge of forests, we can render some ledges in some spots now. Additionally, we could add a border to our world with ledges and cliffs. The border doesn't always have to be trees or walls now it can be natural landscapes and ledges.
-> [TODO] Indoor Rooms: /home/ec2-user/workplace/z-day/.dev/features/FEATURE-INDOOR-ROOMS-TODO.md [TODO]
-> [TODO] Buildings: /home/ec2-user/workplace/z-day/.dev/features/FEATURE-OUTDOOR-BUILDINGS-TODO.md
-> [TODO] More Tiles 
  -> /home/ec2-user/workplace/z-day/.dev/TILE-IDEAS.md
  -> /home/ec2-user/workplace/z-day/.dev/TILE-IMPLEMENT-FROM-TODO-LIST.md
  -> School buses?
- [TODO] Player sprite
  -> Add an outline
  -> Try to make it more like the reference art:
    -> /home/ec2-user/workplace/z-day/.dev/assets/sprites/16x32-main-character
    -> /home/ec2-user/workplace/z-day/.dev/assets/sprites/256x256-main-character
- [TODO] Build more enemy sprites
  -> With outline (existing art style)
  -> 8 directional movement now!
  -> Better attack animations - make it holding weapons???
- [TODO] Build more boss sprites
  -> With outline (existing art style)
  -> 8 directional movement now!
  -> Better attack animations - make it holding weapons???
  -> Array of attack animations, different types (slam, dodge, lunge.., slam sledge hammer..)

**P1 (nice-to-have)**
-> [TODO] Journal Feature
  -> Journal UI page, Achievements/Stats/Tasks? Rewards? Days alive
-> [TODO] Sleeper zombie
  -> Spawns in sleep mode
  -> Wakes up if there are player footsteps nearby!
-> [TODO] Sleeping bag Feature
  -> Create sleeping bag world object, make it interactable
  -> Create sleeping bag loot item, make it placeable (player can have it in his inventory)
  -> We can also extend the interactable system and share it with stationary world objects like bed variations (in houses, indoors)
  -> If player is within range, and they press the interact key, we "mount" the bed (like mounting the 50cal weapon) and it triggers the sleep transition.
  -> black fade screen transition, reset to daytime, full heal the health bar
  -> DO NOT change the hunger level, hunger status the same
-> [TODO] Puddle Tile
  -> Static object like bush/rock, no hit-box
  -> For now, don't add a sound effect or anything, it's just visual
  -> 3 varitaions of the puddle, different sizes
  -> 3 more variations of pairs of puddle, one smaller, one medium (next to eachother, slightly overlapping)
  -> 6 in total!
-> [TODO] Player armor/items
  -> Maybe remove ARMS from the default player model, and have arms_boilerplate, then each item has arms_item_model standlone?
  - Feature: in-game weapon/item sprite, player is holding it (idle, and shoot/use animation) (with small animations like flash vfx)
  - Feature: in-game armor sprite, rendered on top of current player sprite
-> [TODO] Swamp Zombie
  -> Generate a sprite, 8 directional
   Swamp zombie, doesn't move, just popups up and throw posion balls (or brains)
  -> Just the head popping out of water, then arms come up when it throws
  -> Can plop into water and dissappear, needs idle animations. Like: underwater, half_above_water_creeping, above _water_notices_player, above_water_throw_animation
  -> Need to wire up a throwable item in-game, like grenade throwing


**Honorable Mentions**
- Rock stone wall (like picket fence)
- Weapon: Tear gas (cloud of gas), poision effect de-buff
- More VFX (combat, movement, dash, smashes, breaking items)
- Big Feature: repairing items with material (radar/radio), like minor crafting?
  -> repair generators, doors, machines, to unlock new parts of the map!
  -> static objects can have "inventories"??
    -> that would solve the infinite ammo bug with mountable weapons, maybe they have inventory with ammo, we can reload them, but it runs out.. we don't store ALL inventories in game-store, we only do a one-time generation when the player OPENS it. That way, we only have to store this inventory in gameStore additive, and we don't have to calculate all inventories at build-time.
- Spawn logic
  -> need to adjust the spawn rates per room? Indoor small rooms should not have many zombies spawn in small space. And it shouldn't calculate TOTAL mob count for an entire room globally, since large rooms can spawn them really far from player, and player can wander without many zombies. We need a simple system that spawns them in good locations for decent gameplay, and it's also slightly based on difficulty rating of a room. Maybe spawn rates don't vary as much, but difficulty determines the *type* of mobs that spawn, harder zone = stronger mobs.
  -> audit how the boss currently spawns, is that a good implementation?
- Feature: farms??
-> Improve build mode:
  - make it much easier to place/pick up placeables..
  - rotate place-able items (Q/E keys)

## Game Content

**Bosses**
> some bosses have weaknesses, depending on environment, kinda like
Pokemon

- Swamp based boss (slime, roots)
- Water based boss (Steam, sprays water jet)
- Zombie Scientist boss (Zapping, Electic, closes doors) - In hospital, half human
- Junk Yard box (throws metal/junk)
- Steampunk sewer boss (send rats to attack, steam/vents, sludge, green sludge water)

**Buffs/Power-ups**
- Strength: amplified attack
- Bullet mania: double bullets? triple-shot?
- Healing: auto-heal for short period
- Resistance: take less damage

**De-buffs/Weaknesses**
- Poision
- Water
- Electricity
- Fire

## Pop-culture References

- like in the movie 21 days where the little monkey is sitting in the chair and watching all of these TVs, I could have a cut scene where there’s a zombie strapped out to the chair, watching all of these TVs being trained.
- Reference: 2-page DNA research paper!
- Say hello to my little friend” (cut scene, achievement, or first time picking up a weapon, or item description)
