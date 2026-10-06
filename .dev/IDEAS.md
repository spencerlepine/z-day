## Ideas
  
-> [IN PROG] Split game store

**Need** 

**Want**
-> Save slots:
  -> Build the UI page
      -> only highlight the import button if there is an avialable slot
      -> When we import a .json file, it should write to the NEXT available slot in the list
      -> There's no UI to enter slot name, it's just filled/empty, and it saves saveSlotId internally
      -> When building the UI: only call switchSaveSlot and deleteSaveSlot from menus, not during gameplay
        ```
        [ SAVE 1] [EXPORT-ICON] [DELETE-ICON]
        [ SAVE 1] [EXPORT-ICON] [DELETE-ICON]
        [ SAVE 1] [EXPORT-ICON] [DELETE-ICON]
        [IMPORT]
        [BACK]
        ```
  -> Make sure gameloop memory and gamestore is wired to map to saveSlotId
  -> In memory during gameloop/gameplay, everything maps and reads from saveSlotId partition in indexDB now

-> Prompt review this: /home/spenlep/workplace/z-day/.dev/features/MULTIPLAYER-IDEA.md
-> Ground spikes feature (holes, then spikes come out when you walk over it, with tiny delay)
-> Knock-back effect for some weapons
-> Concrete sidewalks
-> UI Improvement: on mounted gun, show AMMO count, and show temperature thermometer, on left bottom corner of UI!! Little ammo bullet icon (bullet type?!), with number OR infinity symbol
-> Improved buildings, not always HARD edge corners..
-> Open Garage doors should act as interactable doors too, (it's weird to have a small door next to a big opening in a building). This only applies to buildings that have a garage AND existing door. Not EVERY garage needs to be a door. So basically, existing front entrances have 2 doors now
- Missing gameplay mechanics: radiation damage, the chem-suit item, keys or crowbars for grate gates, cave-ins blocking the way, usable turrets, traps, moving platforms and closing boss doors are all art only. The checklist's darkness and locked-door items cover part of this and are still [TODO].
-> Some overworld areas can only be reached THROUGH indoor rooms
-> Puzzles, for small rewards and secret areas..
  -> interactables state system?
-> Outdoor wall thats 1.2 full height, with footing bevel -> military concrete barriers (with broken variations, rebar..)
-> Graffiti decals
-> Remove the "D" to cut fence feature? Need to create cut sprites maybe..
-> Fix fence sprite to have partially damage variations, when grenade impacts them
-> New ground tiles: trenches, blast craters.
-> Journal Feature
    -> Journal UI page, Achievements/Stats/Tasks? Rewards? Days alive
-> Sleeper zombie
    -> Spawns in sleep mode
    -> Wakes up if there are player footsteps nearby!
-> Player armor/items
    -> Maybe remove ARMS from the default player model, and have arms_boilerplate, then each item has arms_item_model standlone?
    - Feature: in-game weapon/item sprite, player is holding it (idle, and shoot/use animation) (with small animations like flash vfx)
    - Feature: in-game armor sprite, rendered on top of current player sprite
-> Swamp Zombie
  -> Generate a sprite, 8 directional
   Swamp zombie, doesn't move, just popups up and throw posion balls (or brains)
  -> Just the head popping out of water, then arms come up when it throws
  -> Can plop into water and dissappear, needs idle animations. Like: underwater, half_above_water_creeping, above _water_notices_player, above_water_throw_animation
  -> Need to wire up a throwable item in-game, like grenade throwing
-> Indoor room improvements
  -> Rounder indoor walls (sewer)
  -> More advanced indoor rooms, larger floor maps that overflow the viewpoirt (mostly underground or large buildings, not ground-level)
  -> Indoor room generator makes bumpy walls for caves (like cliff rocky walls)
  -> Indent 1/2 height holes for interiors, adds depth, basically an indoor cliff/ledge feature
    -> the waist-high metal fence on ledge, big drop (industrial factory, like silo)
- Trains biome
- Weapon: Tear gas (cloud of gas), poision effect de-buff
- More in-game VFX (combat, movement, dash, smashes, breaking items)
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
-> Ambient fog
-> [TODO] Build more boss sprites
  -> With outline (existing art style)
  -> 8 directional movement now!
  -> Better attack animations - make it holding weapons???
  -> Array of attack animations, different types (slam, dodge, lunge.., slam sledge hammer..)

## Game Design

Game idea overall:
-> [DONE] One life, no respawn
-> [DONE] Hunger bar and food, must keep eating
-> [DONE] Health bar, take damage, bleeding debuffs, and use medicine/bandages, or sleep to recover
-> [DONE] Night and day time, can only sleep at night
-> [DONE] Spawn in the forest, run around, collect food, bandages, hand-held weapons
-> [DONE] discover beds, heal at night, find firearm weapons (more powerful)
-> [PARTIAL] find tools that unlock more doors/fences, (crowbar, hatchet,etc)
-> [PARTIAL] find keys in chests and unlock more doors/areas
-> [PARTIAL] tame dogs, build mini army
-> [PARTIAL] Building mode (placing barb wire, sleeping bag, chest) - build little base to come back to
-> [TODO] World rooms have limited resources, MUST keep moving to collect more (.e.g food), can't idle in one area forever..

Other features, not important for the AI
-> [TODO] Build farms, traps, bases
-> [TODO] Repair items (like a generator, or motor - to unlock new area)
-> [TODO] Collect XP, upgrade the skill tree
-> [PARTIAL] Secret areas, easter eggs, 1x1 tunnels to crawl through
-> [DONE] Boss fights, acquire special items
  -> increase in difficulty as you get closer to boss
-> [DONE] Areas get more difficult, need to work towards the lab final boss area
-> Non-linear map progression, you can take multiple routes, come back to areas when you are stronger, you could run into hard area too early and need to flee
  -> there's no garuntee it's safe, it adds an element of suspense to the game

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
