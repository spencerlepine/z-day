Item registry: /Users/spenlep/workplace/z-day/src/entities/items/ItemRegistry.ts

## Idea

I want to extend the item system in my game. Currently all the items can be stored in the player inventory, and they can also be dropped. I want to reclassify a few of the existing items in my game, and implement some new functionality. I want to build a system for collectible items. This means that during the gameplay we can find these items or obtain them in the ideas that they are a one time collectible item. They are special and they don't serve the typical purpose of a consumable over a weapon. They won't actually be usable tools and there's no purpose to store them in the player inventory. Instead, they could be used to unlock game features. This could help us build out a system of progress progression in the game. For a hypothetical example, we might show a map, but we won't display this map until the player has obtained that map item.

## Obtaining the items

These items can be lootdropitems (or in chests), and once we collect it, it will NEVER be droppable. It will persisted in the global game store and stored to mark that we have them. We don't care about quantity, only when it has been picked up at all. If we pick up a second one, just silently accept it.

Note, the lootdropitems should have an INFINITE timer when they spawn, the _collectable item type should NEVER despawn. This will ensure we don't LOSE the item if the player doesn't realize it's a one-time special item.

## Collectable Items (hard-coded by game developer)

Journal (monster podedex)
Compass/Map? (map)
Radar (radar HUD)
Door key (you can collect keys that lead to map areas, we can't drop these keys though ever, that would be bad gameplay). We could create a few more keys in ItemRegistry with these names: (re-use the key sprite, don't worry)
  - Vault Door Key
  - Warehouse Door Key
  - Lab Door Key

## Implementation

### Phase 1 - marking the items collectable & persisting

For now, we should apply the mediator to the item in the registry.
That will need to update the inventory system in our game and make sure that we never add this item to the inventory. It will never be added to the player inventory. Note, they could be stored in the enemy inventory or a chest inventory – it'll just never be added to the player inventory if they try to pick it up.
This will be special logic we will go into a separate collectible inventory. Then we should update the game store and add that item to the collectible inventory: /Users/spenlep/workplace/z-day/src/constants.ts

/Users/spenlep/workplace/z-day/src/state/gameStore.ts

### Phase 2 - obtaining cut-scene

 I want to add some new functionality to my game too. Upon equipping that item and storing it in game store we should also do a one time thing and trigger the cut scene. In the item Meta data we will add the fields for the cut scene in the images. This should be an existing pattern used in the world rooms metadata: /Users/spenlep/workplace/z-day/src/assets/maps/001_overworld.json - we should only ever play that cut scene one time. This should be pretty easy to wire up in the game. Basically, when the player picks up a special item like a map, it'll play a one time full screen cut scene and show them that this is a special item. Then when they close that cut scene, you'll never play again. No the only problem with this is handling page refresh. If I refresh the page in the bill of the cut scene, we need to make sure the game reopened that cut scene. We might be at the point where we to store and persist a global pendingCutSceneId value in gameStore, and upon initial page load of the game, we should check that and reopen the cut scene if needed. Once we hit the last slide or we skip it, it should be marked complete. Whenever we check that pending cut scene ID – we should check if it's marked complete first. That way if there's ever a stale pending cut scene in the game store, we still won't play it again because it was marked complete. For the items just add a placeholder PNG in one slide of the scene - and then text could just be hardcoded to be the title of that item.

### Phase 3 - Gating features based on collectable

For the last part, now that we allow the player to obtain this item, we need to actually implement the business logic to enable certain game features only if they have that item collected.

For example, I will only enable the in-game radar HUD if the player has that item collected. When the radar HUD file loads, it could check that global game store and see if that item is currently in the collected array/map. If present we will render – if not present, we won't render.

The other features:
- Map (this will be a tab in the inventory UI - currently it's disabled) - the gate will hide the top tab title and the actual tab itself is inaccessible
- Journal (this will be a tab in the inventory UI - need to create a NEW tab) - the gate will hide the top tab title and the actual tab itself is inaccessible
- Doors: the doors will be a unique, interesting implementation. Now we're gonna need logic to wire the doors to check that global store. For the required key item, we need to check if the collectible item has been collected. Doors will also continue using the existing business logic for things like crowbars. Some doors will be special and require a key – and other doors will be generic like wood, and they can be smashed which requires a tool. We need to have proper branching and support both of these. But of course it won't be checking the inventory anymore. I'll be checking the game store.

Make sure to add no handlers to everything and make it safe. We should never assume that that collectible item array is present in game store and it should be backwards compatible – because the old game versions didn't have this collectible storage.
