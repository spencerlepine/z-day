# Z-Day — Game Developer Guide

## Overview

2D top-down zombie survival RPG running entirely in the browser. Single-player, no backend.

**Stack:** Vite · PixiJS (rendering) · Howler.js (audio) · Zustand vanilla (state)  
**Dev server:** `npm run dev` · **Build:** `npm run build`

---

## Art Guidelines

- **Style:** Top-down 2D pixel art, 16×16 px base tile size
- **Format:** `.png` with transparent background
- **Character/enemy sheets:** multiple animation frames in a horizontal strip; paired with a `.json` atlas describing frame positions
- **Item sprites:** single 16×16 frame, no sheet needed
- **Interactable sprites:** one closed state + one open/broken state, no sheet needed

---

## Adding an Item

**1. Add the sprite**

Drop a 16×16 `.png` in `src/assets/sprites/items/`.

**2. Register the item ID**

Add an entry to the `ItemId` enum in `src/entities/ItemRegistry.ts`:
```ts
MY_ITEM = 'myItem',
```

**3. Add the item definition**

Add an `ItemDef` entry to the `ITEM_REGISTRY` map in the same file:
```ts
[ItemId.MY_ITEM]: {
  id: ItemId.MY_ITEM,
  name: 'My Item',
  description: 'What it does.',
  sprite: '/sprites/items/my-item.png',
  droppable: true,
  consumable: false,
  stackable: true,
  maxStack: 10,
  metadata: { rarity: Rarity.COMMON },
},
```

Key `metadata` fields: `rarity`, `attackStat`, `attackCooldown`, `healAmount`, `ammoType`, `weaponType`, `fireSound`.

**Rarity variants (weapons/melee):** create one `ItemId` per rarity tier (`MY_WEAPON`, `MY_WEAPON_RARE`, `MY_WEAPON_EPIC`, `MY_WEAPON_LEGENDARY`) and use the `makeWeapon` / `makeMelee` helpers already in the file.

---

## Adding an Enemy

**1. Add sprite sheets**

Create a folder `src/assets/sprites/16x16-enemy-<name>/` with these files (matching the naming exactly):

```
16x16 All Animations-Sheet.png
16x16 Attack-Sheet.png
16x16 Idle-Sheet.png
16x16 Run-Sheet.png
16x16 Spawn-Sheet.png
16x16 Walk-Sheet.png
attack.json
idle.json
run.json
spawn.json
```

**2. Register the enemy type**

In `src/entities/EnemyTypes.ts`:

```ts
// 1. Add to the enum
export enum EnemyType {
  MY_ENEMY = 'my_enemy',
  // ...
}

// 2. Add a stat block to ENEMY_TYPES
[EnemyType.MY_ENEMY]: {
  sprite: '/sprites/16x16-enemy-my-enemy/',
  attackSprite: '/sprites/16x16-enemy-my-enemy/16x16 Attack-Sheet.png',
  sounds: {
    attackSound: '/sfx/NPC/beetle/bite-small.wav',
    hurtSound: '/sfx/NPC/slime/slime1.wav',
    deathSound: '/sfx/NPC/slime/slime4.wav',
    spawnSound: '/sfx/NPC/slime/slime5.wav',
    walkSound: null,
    idleSound: '/sfx/NPC/slime/slime2.wav',
    idleSoundInterval: [4, 8],
  },
  stats: {
    health: 80,
    attack: 10,
    speed: 1.0,
    attackRadius: 1.2,
    attackCooldown: 1.0,
    awarenessRadius: 5,
    hitboxW: 12,
    hitboxH: 14,
    hitboxOffsetX: 6,
    hitboxOffsetY: 9,
  },
  lootTable: [Rarity.COMMON, Rarity.RARE],
  maxDrops: 2,
},

// 3. Add to SPAWN_WEIGHTS (must sum to ~1.0 across all types)
{ type: EnemyType.MY_ENEMY, weight: 0.2 },
```

**Loot table** entries are either a `Rarity` tier (picks a random item of that rarity) or a literal `ItemId` string for a guaranteed drop.

---

## Adding an Interactable

**1. Add sprites**

Drop a closed and open `.png` pair in `src/assets/sprites/interactables/`. Doors can be `16×32` (2 tiles tall); everything else is `16×16`.

**2. Register the type**

In `src/entities/InteractableRegistry.ts`:

```ts
// 1. Add to enum
export enum InteractableType {
  MY_CRATE = 'my_crate',
  // ...
}

// 2. Add definition to INTERACTABLE_DEFS
[InteractableType.MY_CRATE]: {
  type: InteractableType.MY_CRATE,
  breakable: true,          // attack to open
  disappearsOnInteract: false,
  interactAction: 'attack', // 'attack' | 'consume'
  lootTable: [
    { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
  ],
  closedSprite: '/sprites/interactables/my-crate-closed.png',
  openSprite: '/sprites/interactables/my-crate-open.png',
  closedColor: 0xffffff,
  openColor: 0xffffff,
  tileHeight: 1,            // 1 = 16x16, 2 = 16x32
  interactSound: '/sfx/inventory/wood-small.wav',
},
```

Optional fields: `requiresInventory` (item ID the player must hold), `requiresKey` (key string matched on map instance).

**3. Place it on a map** — see Adding a Map below.

---

## Adding a Map

Maps live in `src/assets/maps/` as `.json` files.

**Naming convention:** `overworld_X_Y` for world grid chunks, `room_<name>` for interior sub-rooms.

**Minimal map template:**

```json
{
  "id": "overworld_1_1",
  "name": "East Fields",
  "width": 40,
  "height": 30,
  "tileSize": 16,
  "difficulty": "moderate",
  "spawnX": 5,
  "spawnY": 5,
  "tilesets": ["terrain", "buildings"],
  "layers": [
    { "name": "ground", "data": [ /* tile IDs, width*height entries */ ] },
    { "name": "walls",  "data": [ /* 0 = passable, non-zero = wall tile */ ] }
  ],
  "interactables": [
    { "id": "crate_01", "type": "wooden_crate", "x": 10, "y": 8 }
  ]
}
```

**Difficulty values:** `safe` · `moderate` · `dangerous` · `hostile` · `nightmare` · `hell`

Tile IDs reference the tilesets listed. `spawnX`/`spawnY` are tile coordinates (not pixels). Each interactable `id` must be unique within the map — it's used to track open/looted state across sessions.

**Doors between maps:** add `"destination": "overworld_1_2"` to a door interactable entry.

---

## Adding Sound Effects

Drop `.wav` files into the appropriate subfolder under `src/assets/sfx/`:

| Folder | Use for |
|---|---|
| `sfx/battle/` | Weapons, explosions, impacts |
| `sfx/inventory/` | Item pickup / equip sounds |
| `sfx/interface/` | UI feedback |
| `sfx/world/` | Doors, environment |
| `sfx/NPC/<creature>/` | Enemy voice lines (attack, hurt, death, idle) |
| `sfx/misc/` | One-offs that don't fit elsewhere |

Reference sounds by path string starting with `/sfx/...` — the same format used in `EnemyTypes.ts` and `ItemRegistry.ts`.

---

## Input Controls

| Button | Key | Action |
|---|---|---|
| D | KeyD | Attack |
| W | KeyW | Use / interact / pickup |
| A | KeyA | Inventory (gameplay) / Map (pause) |
| X | Escape | Back / close |
| P | KeyP | Pause |
| LZ | KeyQ | Scroll slot left |
| RZ | KeyE | Scroll slot right |
| D-Pad | Arrow keys | Move (gameplay) / Navigate grid (inventory) |
