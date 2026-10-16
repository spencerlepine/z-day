## Map V2 Interior Rooms Completion

## Algorithms

## Chests / Loot

TODO

## Place Objects / Ledges

## Passive Mob Spawns

Spawn tables and settings like the overworld (deer?!)

## Hostile Mob Spawns

VERY IMPORTANT to balance this. Currently, I think I set a pretty low limit for how many enemies can spawn in a room. All of this was added to the game, source code, I'm pretty sure: /Users/notspencer/workplace/z-day/src - See how we also implemented the existing game balancing spawn tables for the overworld where  they spawn in certain locations — by preference. The spawn location is one part of this, and then the other half of this is the mob cap count.And then of course, even when you spawn the enemies, we also need some persistence in the game.  So if you leave and enter the room, those mobs stay there. And additionally, we need to make sure that if the player kills the mobs, they don't respond in the room for quite a while. Most of that logic is probably in the game today, but we need to make sure it's wired up in the  content YAML where possible, too.