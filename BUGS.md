1. Zombies are freezing when i walk up close to them and i'm within 12px, it's playing like 1 frame every 2 seconds from the attack animation..
2. Debug UI is not working. I set the constant to false, which is fine, but the toggle button in the settings is NOT enabling it at runtime - /Users/spenlep/workplace/z-day/src/ui/SettingsUI.ts
3. Fix the "KEY" item in this game.
  - Currently, when you 'use' it with key "W" it will consume it. Make it notConsumable. It should unlock the door, but the key stays in my inventory
  - Later on in the game, i'll add more room-specific keys. The door will have a property: requiresKey: 'key-item-1', and we'l check if this is in the player inventory or not. Stackable, not consumable



Can you add a feature to this game?

For the bloater enemy -  [EnemyType.BLOATER]: { - /Users/spenlep/workplace/z-day/src/entities/EnemyTypes.ts

I want it to be able to throw grenades at the player. When it's chasing the player, it should randomly throw grenades at random intervals. It should have an accuracy configuration too (so it has a radius to throw towards, not always PERFECTLY at the player).

We will spawn it with 99 grenades in the inventory - and it depletes qauntity each attack just like the player.

Try to build on the existing system and integrate with the enemy AI.
