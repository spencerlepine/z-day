## Ideas

-> Map Feature: indoor rooms
  -> need to flesh out the indoor rooms feature, make it like human homes, hardware shops, abandon buildlings, concrete buildings, hospital, garages, warehouses
  -> dungeon/nested buildings
  -> enter the ground level building floor OR a sewer hatch/ladder
  -> rope/ladder/stair UP or DOWN a floor
  -> multiple floors on the same level, and possibly nested layers DOWNWARDS
-> Map Feature: height illusion
  -> add height illusions to world map rooms, add 1 layer tall "walls" throughout map, with "stairs" to pass through to get to next level
  -> see this tilesheet, how it's an elevated corner peice that seamlessly connects with the next ground tile! /home/ec2-user/workplace/z-day/.dev/assets/sprites/random/8_cave.png
  -> to start, let's just do grass/dirt combinations, nothing else fancy. In the future, we can always extend this to dessert, and urban environments.
-> Improve build mode:
  - make it much easier to place/pick up placeables..
  - rotate place-able items (Q/E keys)
-> Feature: Journal UI page, Achievements/Stats/Tasks? Rewards? Days alive
-> Feature: Sleeping bag, beds in houses (sleep to be daytime..) (heals you to re-up health !!)
-> Ground tile: puddle tiles, splash sound when walking in them
- Weapon: Rocket Launcher, implement the projectile/shooting part
- Weapon: Flamethrower, implement the projectile/shooting part with flame VFX
- Weapon: flare gun, implement projectile shot logic, have zombies chase a flare??
- Weapon: Fire extinguisher can spray, slows down zombies. need to create particle VFX
- Swamp water tile (re-use the water, adjust colors)
- Enemy: Swamp zombie, doesn't move, just popups up and throw posion balls (or brains)
- Weapon: Tear gas (cloud of gas), poision effect de-buff
- UI Improvement: add VFX (combat, movement, dash, smashes, breaking items)
- UI Improvement: VFX: steam, smoke, tear gas, smoldering fire - static world object animation?
- Big Feature: repairing items with material (radar/radio), like minor crafting?
  -> repair generators, doors, machines, to unlock new parts of the map!
- Feature: in-game weapon sprite (with small animations like flash vfx)
- Feature: in-game armor sprite, rendered on top of current player sprite
- Spawn logic
  -> need to adjust the spawn rates per room? Indoor small rooms should not have many zombies spawn in small space. And it shouldn't calculate TOTAL mob count for an entire room globally, since large rooms can spawn them really far from player, and player can wander without many zombies. We need a simple system that spawns them in good locations for decent gameplay, and it's also slightly based on difficulty rating of a room. Maybe spawn rates don't vary as much, but difficulty determines the *type* of mobs that spawn, harder zone = stronger mobs.
- Loot
  -> fianlize the Loot tables
  -> Item progression - balancing the in-world items, so we can stay alive but still need to scavange.
- Feature: farms??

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
