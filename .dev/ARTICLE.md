## Timeline (so far)

Idea -> build protoype, pixi.js game engine, create vite project, choose tech stack (i knew i wanted 2d rpg game)
  -> combine these games: 1) Zelda: a link to the past, 2) Pokemon Black & White, 3) Mini DayZ, 4) Core Keeper
Player sprite sheet, animations (idle, attack) - 4-directional
Add tile collision, enemy hitboxes, combat damage
Super dumb Map generation
NPC/AI - Enemy, mouse, dog
Convert map generation to seed-based so it's deterministic
Tile culling, scalable UI
Room-based map generation, only loads single room (with tile culling ALSO), so it's super scalable
Boss fights (unique attacks/animations)
Player Inventory system, chest system
Game store/persistence, using localStorage/IndexDB
Armor system
Debuffs/Buffs
Weapons, different attack stats
Throwable weapons (grenade, molotov)
Placeable items + build mode (barb wire, sleeping bag)
Interactables (chest, doors opening, breaking fences)
Key system, lock doors unless you have the keys
Add rolling/dash feature and player sprite animations (also added sprint, but that's existing animation). There was no sprite art for this for a while, since it was really hard to draw..
More tile art for ground pieces, rounded corners and tileable shapes
Tile art for outdoor walls, seamless corners
Tile art for indoor walls, seamless corners
Create a bunch of tile art, outdoor buildings, interiors, prop objects
Create trees/forests, spawn them around map and build natrual borders
Add biomes to map generation, rivers, forest, different ground themes. Throw related buildings in those areas (all build-time and seed-based)
  -> connecting different areas with transcitions, making a 8+ room connected map
Adding layers to indoor rooms, basements, attics, multi-layer going very deep and nested
Adding ledges tile art (single ledges, cliff n+ ledges, ledges on water edge), seamless rounded corner, rock/bumpy shapes. This added world depth in a 2d world, without any 3d mechanics
Created system for generating building sprites, adding complex roof shapes and variations
Created system for indoor wall decals and outdoor decals (windows, doors, ..)
Adding variants for world objects (burnt, damaged,.. ), tanks, cars, buildings.. etc - re-use the 3d model, but have different paint style or re-usable damage designs - easy to maintain without maintaining TWO+ models.
Game balancing - player health, healing items, damage for each weapon, enemy attack/health
Game balancing - spawn logic, spawning enemies based on room difficulty, spawning more at night, preventing them from spawing too many times in indoor rooms
Shaders - outdoor lighting night/day, rain effect, indoor darkness effect (requiring headlamp, night vision)
Minimap+Map feature - show pixelated minimap, shows enemies with radar item equipped, player can open full-screen map to see where they visited with fog-of-war style reveal, player can track doors they previosuly opened and retrace their steps
New player sprites - 8-direction with ROLL animation. I created the 3d model and rigged it to animation rolling animation instantly!!!
New dog/enemy sprites - with 3d models or zombie/dog now, it was one setting to output 8-direction sprites now, greatly improved the feel of the game .Especially the 8-dir deer, it looked so good.
Mountable weapons - humvee, tank, turrents, rocket launcher seat - very fun feature. building the mounting mode feature which renders cursor (and player is stationary), turntable 360 ability, and overheating/cooldown logic. The hardest part was generating the art sprites!
Map area progression, difficulty, leading them through areas to get to boss
Adding cut-scene features
Adding dialog feature

## TODO (coming soon)

More game content (haunted house, new biomes, new items, more lore/storyline)
More game features: mob farming, base building, puzzles, skill tree!?

## Toy features:
- AI Player tool, able to training a small network to play the game
- LAN Multiplayer functionality - Host-client-master architecture, shared game state
  -> Friends play together
  -> Play against the AI?!