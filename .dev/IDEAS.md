## Ideas

-> [IN PROG] Indoor rooms: /home/ec2-user/workplace/z-day/.dev/features/INDOOR-ROOM-CHECKLIST.md
  
-> [IN REVIEW] Buildings: /home/ec2-user/workplace/z-day/.dev/features/FEATURE-OUTDOOR-BUILDINGS-TODO.md
  - [IN PROG] Run Roof tool extension prompt: /home/spenlep/workplace/z-day/.dev/features/ROOF-TOOL-ADDITION-PROMPT.md
  - [BLOCKED] Update buliding prompt to be aware of walls:
    -> Tell the OUTDOOR_WALL agent to add ideas or mention the walls that should be paired with certain buildings (doesn't have to be perfect 1:1 pairs, can be a mix): ``claude --resume 119ab10b-eee5-4743-b052-68402c23e88c``
  - [BLOCKED] Finalize the building prompt with a fully built tool, do /prompt-review
  - [BLOCKED] Run the final building feature prompt

-> [IN PROG] Map border improvements -> /home/spenlep/workplace/z-day/.dev/features/MAP-BORDER-IMPROVEMENT.md

**P0 (must-have)** 

- [BLOCKED] Build more enemy sprites
  -> With outline (existing art style)
  -> 8 directional movement now!
  -> Better attack animations - make it holding weapons???
- [BLOCKED] Build more boss sprites
  -> With outline (existing art style)
  -> 8 directional movement now!
  -> Better attack animations - make it holding weapons???
  -> Array of attack animations, different types (slam, dodge, lunge.., slam sledge hammer..)

**P1 (nice-to-have)**
-> Indent 1/2 height holes for interiors, adds depth, basically an indoor cliff/ledge feature
  -> the waist-high metal fence on ledge, big drop (industrial factory, like silo)
-> [TODO] New ground tiles: trenches, blast craters.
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
-> Indoor room generator makes bumpy walls for caves (like cliff rocky walls)
- Rail road track ground tiles
- Trains biome??
- Red blast zone highlight (better UX, i can tell if I'm out of the blast zone, and it's easer to see the little grenade on ground. Maybe little flashing red radius outline)
  -> also maybe show the landing spot of rockets? (half-way after they launch, then show it)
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
