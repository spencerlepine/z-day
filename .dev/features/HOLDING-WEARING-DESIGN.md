# Wearing Holding

character-sprite-generator-tool
base-player-sprite (from this tool)
import item.model (from item-sprite-generator tool)
import armor.model (from this tool)

Draw the arms/hands, based on two, or one-handed item type
Draw running, walk
Draw attack based on shoot, throw, swipe item type

-> CAN apply to enemies OR players


---

Please help me add a feature to this: /home/spenlep/workplace/z-day/GAME-CONTENT.yaml


I want to extend this document a little bit.This document is defining the schema and structure of my game.We need to follow game design best practices.  And make it a maintainable project.

Now the idea that I'm thinking through for this task is:
1. in-game sprites/art for player armor
2. in-game sprite/art for equipped item

Beyond just the player sprite moving around, I want to be able to render  Some art on top of that current base player art. This is a pretty popular pattern in games, and it makes the character look a lot more customizable. The only challenge with this is drawing the art, and usually that's the most time consuming part. But logically, it's pretty easy to implement in the code.

We're not going to be writing any code for this. But I just need to define the schema and make sure they-  Tap to each other correctly. I can add some.  I'll really plate to the content file and get this fleshed out. We're basically thinking about the high-level game design and how we break this down.

For the armor in my game, the player can aqcuire an armor loot item, which is stored in their inventory. Then, they can open InventoryOveralay and equipped that armor piece to their armor slot. Then, the player has it "equipped", and it can change their stats or something. When an armor is marked equipped, that is when we want to render it on the player visually. This player sprite is eight directions, And I'll need to draw The armor in the right perspective, wherever the player is facing. It will need to be layered on top of that player.  I think we should ship the smaller refactor in the game. We need to decouple the armor from the player.  Alright. One artist can draw the player and the different artist can draw pieces of armor that go on top of the player. This is a typical pattern in games.  For the art, we will assume that the artists have already created a sprite sheet.  For each of these. The game source code will just need to import the player sprite sheet and the armor sprite sheet. The positioning of the armor itself will already be determined in the art. The artist will have aligned the armor and the player sprite visually - they each use the same sprite image size, and the armor is fixed position so it floats over the player correctly.

For the schema and business logic, we only need to know _which_ armor is equipped, and playerFacingDirection to know which frame of the sprite sheet to show. 

For the armor, we don't needed pieces of armor like chest/head/feet - The game will only have one Armor Slot globally. That keeps it easy to build this feature. So, player can only have one at a time, like "night vision" headgear equipped, OR the body armor. That adds some variation to the game, so depending on which biome they're in, they have to equip different gear. And then it makes it easy to draw visually, because we only have to add one armor layer above the player.


---

Next is the in-game item sprite - like a weapon or tool.

When then player equips and item to the MenuSlotBars, they can scroll through the slot bars in game and equip different items. There is always a menu slot bar.  Selected at all times. Whether it is an empty slot or it is a populated slot. A player can equip any item into that slot. The game doesn't care about what lives there. They could equip a weapon to attack, food to consume, or no-op things like duct-tape. The game handles the action buttons and automatically determines.  What impresses based on what is being held.

You don't need to worry about all that business logic, though. The only thing we need to know is if we have empty hands or if we're currently holding something. { isHolding: true|false, currentlyEquippedItemId: <itemId>, requiresTwoHands: true|false }.

If we are holding an item, we will want to render the item sprite in game.

This will follow a similar pattern to the armor, where where render the little sprite overlay if present.


Note, OffHandSlot is out-of-scope, that's like something that would be on the players belt.

---

Notice, we are using 2-dimensional pixel art to create a mini 3d illision. 

For the art itself, we can always tweak it, redraw, and improve - but the business logic of the code will always be the same. Even for the layering of the sprite when player is facing different directions, the business logic stays the same! THat's becauase the artist will hide or show the item sprite around the silluhouet of the player, so they cacluate this when they are drawing.

---

Overall, we're extending the player sprite to have new layers, so now it's
0. Player sprite
1. Armor sprite (overlay on player)
2. Item sprite (overlay on top of armor)

The games source code is here if you need to skim through for context: /home/spenlep/workplace/z-day/src


---

Came you take a look at my GAME-CONTENT.yaml and make sure we support this schema and mapping of armor/items?

The yaml is the source of truth for this new feature design. Don't worry if the games source code is currenty stale.

I think I'll need the following breakdown roughly


```
art/
  items/
    - item_nameA/
      item.png (EXISTING)
      held-item-spritesheet-all-directions.png (NEW)
    - hatchet/
      hatchet.png (EXISTING)
      held-hatchet-spritesheet-all-directions.png (NEW)
    - armor-itemA/
      armor-item.png (EXISTING)
      worn-armor-spritesheet-all-directions.png (NEW)
```
