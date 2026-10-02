## Play-Testing Bugs

-

## Ideas

-> Feature: show map marker icon for TAMED dogs on the mini-map, tamed only
-> Bug: Dash needs to rolll foward sightly more tiles. the animation needs to take this long still, but I want it to dsah further forward, curerntly it's the same disatnce as walking, we're not gaining and distance/speed..
-> The "hurt" red flashing player sprite is rendering to far left sometimes, it's flash appearing and looks bad
- Finalize the styles for LootItemDrop, use 1px shader highlight instead of a circle
  - Feature: Shader for 1px white pixel outline? Instead of manually drawing them
- Finalize art for tree and stump, get rid of the current sprites
- Finalize the edges of water? make it smoother
- Add bump texture to grass/gravel/dirt
- Add wave text to water
-> /home/ec2-user/workplace/z-day/.dev/TASK-FIX-PATCHES.md
- Add more trees and real forest borders
- Spawn logic
  -> need to adjust the spawn rates per room? Indoor small rooms should not have many zombies spawn in small space. And it shouldn't calculate TOTAL mob count for an entire room globally, since large rooms can spawn them really far from player, and player can wander without many zombies. We need a simple system that spawns them in good locations for decent gameplay, and it's also slightly based on difficulty rating of a room. Maybe spawn rates don't vary as much, but difficulty determines the *type* of mobs that spawn, harder zone = stronger mobs.
- Feature: Sand ground tile, just liek gravel/dirt patches
- Feature: Fire extinguisher can spray, slows down zombies. need to create particle VFX
- Feature: mountable stationary weapon (e.g. 50cal), can rotate and shot, weapon can overheat to avoid over-use
  -> /home/ec2-user/workplace/z-day/.dev/MOUNTABLE-WEAPON-FEATURE.md
- Feature: flare gun, + zombies chase a flare (shoot or throw)
- Feature: light gas/propane with lighter+matches
- Feature: rotate place-able items (Q/E keys)
- Feature: place det wire and light with match?
- NPC: Crow NPC
- Enemy: Swamp zombie, doesn't move, just popups up and throw posion balls (or brains)
- Weapon: Rocket Launcher
- Improve build mode, make it much easier to place/pick up placeables..
- Weapon: Flamethrower
- Weapon: Tear gas (cloud of gas), poision effect de-buff
- UI Improvement: add VFX (combat, movement, dash, smashes, breaking items)
- UI Improvement: VFC for Liquid, bubbling water/mud volcano
- Feature: repairing items with material (radar/radio), like minor crafting?
- Feature: VFX for smoke/smoldering fire, static world object animation?
- Feature: UI page for Achievements/Stats, in the Journal? Checklist of tasks to complete, get an item?
- Feature: weather, rain/fog
- Feature: in-game weapon sprite (with small animations like flash vfx)
- Feature: in-game armor sprite, rendered on top of current player sprite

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

## Tile Ideas

Static Ground Tile:
- Grass
- Dirt
- Gravel
- Water
- Sand

Static World Object:
- Tree
- Bush
- Rock
- Dead log
- Building wall
- Building roof
- Small wall
- Stair N/S
- Stair E/W
- Car
- Shipping Container
- Lamp post


Interactable World Object:
- Chest
- Wall ladder
- Ladder hole
- Door N/S
