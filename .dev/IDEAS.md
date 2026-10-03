## Ideas

-> [IN PROG] New Tiles: /home/ec2-user/workplace/z-day/.dev/TILE-IMPLEMENT-FROM-TODO-LIST.md
-> [IN PROG] VFX: /home/ec2-user/workplace/z-day/.dev/VFX.md
-> [IN PROG] Ledges: /home/ec2-user/workplace/z-day/.dev/FEATURE-OVERWORLD-HEIGHT.md
-> Map Feature: indoor rooms
  -> need to build ground/wall tiles for:
    -> human homes, hardware shops, abandon buildlings, concrete buildings, hospital, garages, warehouses
  -> need to build indoor objects for:
    -> human homes, hardware shops, abandon buildlings, concrete buildings, hospital, garages, warehouses
    -> chests/cabinets,shelves..
  -> need to improve indoor doors, multi-level
    -> Currently, it's just full-size wall doors, and hallway transition gaps
    -> I want to expand this to: ladder wall (to go up), sewer hatch (to go down), ladder hole (to go down), stairs up, stairs down, rope wall (to go up), rope hole (to go down)
    -> this helps us build nested floors and going deeper, or going UP for higher levels in towns/houses
-> Outdoor buildings:
  - Concrete builds, broken, variations
  - Town homes
  - Market houses, simple american downtown, resturaunt, broken down abandoned 
  - Roofs/varations of roofs
  - TODO
-> Feature: Journal UI page, Achievements/Stats/Tasks? Rewards? Days alive
-> Feature: Sleeping bag, beds in houses (sleep to be daytime..) (heals you to re-up health !!)
-> Ground tile: puddle tiles, splash sound when walking in them
- Weapon: Rocket Launcher, implement the projectile/shooting part
  -> Wire together the particle effect: /home/ec2-user/workplace/z-day/.dev/TASK-WEAPON-VFX-TRAILS.md
- Weapon: Flamethrower, implement the projectile/shooting part with flame VFX
  -> Wire together the particle effect: /home/ec2-user/workplace/z-day/.dev/TASK-WEAPON-VFX-TRAILS.md
- Weapon: Fire extinguisher can spray, slows down zombies. need to create particle VFX
  -> Wire together the particle effect: /home/ec2-user/workplace/z-day/.dev/TASK-WEAPON-VFX-TRAILS.md
- Weapon: flare gun, implement projectile shot logic, have zombies chase a flare??
- Swamp water tile (re-use the water, adjust colors)
- Enemy: Swamp zombie, doesn't move, just popups up and throw posion balls (or brains)
- Weapon: Tear gas (cloud of gas), poision effect de-buff
- UI Improvement: add VFX (combat, movement, dash, smashes, breaking items)
- Big Feature: repairing items with material (radar/radio), like minor crafting?
  -> repair generators, doors, machines, to unlock new parts of the map!
- Feature: in-game weapon sprite (with small animations like flash vfx)
- Feature: in-game armor sprite, rendered on top of current player sprite
- Spawn logic
  -> need to adjust the spawn rates per room? Indoor small rooms should not have many zombies spawn in small space. And it shouldn't calculate TOTAL mob count for an entire room globally, since large rooms can spawn them really far from player, and player can wander without many zombies. We need a simple system that spawns them in good locations for decent gameplay, and it's also slightly based on difficulty rating of a room. Maybe spawn rates don't vary as much, but difficulty determines the *type* of mobs that spawn, harder zone = stronger mobs.
  -> audit how the boss currently spawns, is that a good implementation?
- Loot
  -> fianlize the Loot tables
  -> Item progression - balancing the in-world items, so we can stay alive but still need to scavange.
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
