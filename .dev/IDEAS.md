## Guidelines

Do not git add or commit anything
Do not run full npm run build - it could break other AI agents, or attempt to build incomplete tool code.
Do not run full map generation script - it could break other AI agents, or attempt to build incomplete tool code.

## Ideas

**In Progress**
-> Delete old humvee/tank art
-> Create Humvee art:  Nice! Copy the new sprite sheets to assets/ . And get this wired into my game: "tools/seed-map-generator" . Also, please aadd this to DEV_TEST_PLACEMENTS too. I
  think the other AI agent imported some of it, so double check before proceeding at each step

**Need** 
-> the sprite art for some door/ladders/hatches are not matching going up/down. There's a little ladder in the middle of the square, it doesn't really show it going UP through the ceiling
-> need to replace the boilerplate gray door sprite
-> Build abandoned/burnt/damaged tank/humvee variations! No turret, just static variations.

**Want**
-> Grey outline while mounted INSIDE weapon? Need to indicate it somewhere when player is hidden in tank, it looks odd not knowing where i am..
-> Mortar mountable weapon
-> Sheild functionality / off-hand weapon? To block, make combat a little easier.. how does core keeper block?
-> Static green humvee "medical" variation, vertical/horizontal only, no turrent. 
-> Improve dead tree art, it looks like smooth plastic..
-> Big industrial fans, spinning animation, static world objects (like how water has animation)
-> Water depth color, more fill colors
->  Proposal: add a MATERIAL value to the end of the AI contract's item categories (ItemCategoryContract in src/contract/Categories.ts). Items with the _material metadata flag (scrap metal, nails, wooden planks, the circuit and logic boards, the control modules, the vinyl record) would map to it instead of the temporary tool mapping in ContractContent.ts. This breaks the frozen AI schema: it needs a schema_version bump from 1 to 2, edits to the frozen meta.test.ts and categories.test.ts, and an updated Python fixture, and because the AI encoder's input layout grows, already-trained models must be retrained.
-> Door bug: we enter a south-facing door, and we spawn in north portion of a room. Hatches/ladders for vertical doors this works fine. but for same-level floor plans, that's nto how real life works. It needs to always spawn in the south part of a room. Fix the map generation to be smarter integration for doors, where they logically line up for the horizontal transitions. Veritcal up/down transitions don't matter - don't worry about that.
-> Item sprite pipeline -> they need a color pallete like other art, but they need a bit more contrast. They in-game art like world objects (trees, ground, etc) all follow one style, and lootDropItems/inventory items might need slightly more contrast. They can allow follow an art style and have black outlines sometimes (MAYBE?), but they have a slightly different color pallete
  -> the sizing is all of and different pixel art sizes (24x24, 32x, all randomly ai-generated)
  -> some art is good, just need to resize it a bit
  -> some art isn't good, need to redraw it completely
  -> some art is good but has bad coloring, not enough contract and all too similar green/grunge style
  -> make a pipeline like object-tile-generator? AI makes the 3d models and iterates, then just run the python to build tilesheet art and import in game. Player just comes in and provides an idea to the AI, which translates it into a 3d model. We can go through and use this to recreate ANY art piece in our game. I'll just go through one-by-one and improve the art as needed. We don't need to migrate the entire item asset pack yet.
-> stronger batteyr to keep night vis alive? early game battery runs out! "Power Pack"
-> Knock-back effect for some weapons
-> Stun effect for some attacks/weapons - if you get affected, it stuns (like losing stamina with the cooldown), and the player/enemy can't move for 0.2secs or something. Makes it much more impactful when you get hit, it feels like it actual crippled you for a moment
-> Movement buffer? Add really tiny cooldown so it's not as rigid, it keeps moving for 0.1s before stopping?
-> New weapon 3d model: Big Sentry/Turret with stationary base! Doesn't rotate when we rotate weapon
  -> maybe like sentry, it's only designed to face one way with cone, not 360 turntable.
-> Humvee
  -> Finalize Humvee art
  -> Create variation with JUST the hull, and second model for mountable turret (shows head like cupola)
  -> Game can spawn static humvee, OR mountable humvee
-> Finish Multiplayer Feature: /home/spenlep/workplace/z-day/.dev/features/MULTIPLAYER-PHASE-2.md
-> Lock in feature? Stays facing enemy during a battle
-> Ground spikes feature (holes, then spikes come out when you walk over it, with tiny delay)
-> New ground tile: Concrete sidewalks
-> Mounted Gun HUD
  -> UI Improvement: on mounted gun, show AMMO count, and show temperature thermometer, on left bottom corner of UI!! Little ammo bullet icon (bullet type?!), with number OR infinity symbol
  -> Mountables can be consumable requiring AMMO, OR they can be infinite. Both have temperature overheat still though
  -> So for some weapons, player has to run back n forth to collect more ammo, they can't carry enough! And it spend rounds FAST, so a stack of 99 will deplete. That adds some built-in difficulty balancing, so they can't shoot forever..
-> Improved buildings, not always HARD edge corners..
-> Open Garage doors should act as interactable doors too, (it's weird to have a small door next to a big opening in a building). This only applies to buildings that have a garage AND existing door. Not EVERY garage needs to be a door. So basically, existing front entrances have 2 doors now
- Missing gameplay mechanics: radiation damage, the chem-suit item, keys or crowbars for grate gates, cave-ins blocking the way, usable turrets, traps, moving platforms and closing boss doors are all art only. The checklist's darkness and locked-door items cover part of this and are still [TODO].
-> Some overworld areas can only be reached THROUGH indoor rooms, like tunnels between areas
-> Puzzles, for small rewards and secret areas..
  -> interactables state system?
-> Outdoor wall thats 1.2 full height, with footing bevel -> military concrete barriers (with broken variations, rebar..)
-> Graffiti decals
-> Remove the "D" to cut fence feature? Need to create cut sprites maybe..
-> Fix fence sprite to have partially damage variations, when grenade impacts them
-> New ground tiles: trenches, blast craters.
-> Journal Feature
  -> Monsterdex renamed JOURNAL?
  -> Journal tab becomes "Skills" tab.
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
- Weapon: Smoke Grenade - blurs the vision of enemies!!!!
- HOLD down shoot key to throw weapons further, short press throws it close
- More in-game VFX (combat, movement, dash, smashes, breaking items)
- Big Feature: repairing items with material (radar/radio), like minor crafting?
  -> repair generators, doors, machines, to unlock new parts of the map!
  -> static objects can have "inventories"??
    -> that would solve the infinite ammo bug with mountable weapons, maybe they have inventory with ammo, we can reload them, but it runs out.. we don't store ALL inventories in game-store, we only do a one-time generation when the player OPENS it. That way, we only have to store this inventory in gameStore additive, and we don't have to calculate all inventories at build-time.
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
