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
- **Item/interactable sprites:** packed into category-based spritesheets (see below)

### Spritesheet Architecture

All static sprites (items, interactables) are stored as **spritesheets** — one PNG per category.
Each sheet PNG has a **sibling `.json`** of the same basename (e.g. `weapons.png` → `weapons.json`)
that describes the sheet's image path, dimensions, and the pixel region of every frame. At runtime,
`SpriteAtlas` (`src/systems/SpriteAtlas.ts`) **auto-discovers** every sheet JSON under `items/` and
`world/interactable-objects/` via Vite's `import.meta.glob`, then crops individual frames using PixiJS `Texture`
regions. No manifest to maintain, and no individual PNGs are loaded at runtime — drop a new `<name>.png`
+ `<name>.json` pair into one of those folders and it registers automatically.

**`src/assets/sprites/` layout:**
```
entities/                 — animated characters (per-animation JSON + strip PNGs)
  enemy/{bloater,revenant,shambler}/
  player/{default,body-armor,chem-suit}/
effects/                  — blood, dust, explosion, fire animation sheets
world/
  map-tiles/              — tileset PNGs + tilesets.json
  objects/                — interactable sheets (doors, containers, fences) + JSON
items/                    — item sheets + JSON (flat, no nested folder)
```

**Sheet locations** (each `.png` is paired with a same-named `.json`):
```
src/assets/sprites/items/
  weapons.png       — pistol, shotgun, m4a4
  melee.png         — crowbar, axe, baseball-bat, knife, frying-pan
  consumables.png   — bandage, bread, syringe, chocolate, medicine-bottle, med-kit, water-bottle, tuna-can
  ammo.png          — ammo-9mm, ammo-12g, ammo-556
  throwables.png    — grenade, molotov, c4
  equipment.png     — boots, chem-suit, body-armor
  misc.png          — door-key, fuel-can, barbwire, wire-cutters
  ui.png            — outline-rare, outline-epic, outline-legendary

src/assets/sprites/world/interactable-objects/
  doors.png         — all door closed/open pairs
  containers.png    — all barrel/crate/box closed/broken pairs
  fences.png        — all fence variants + damaged states
```

New sheets are picked up automatically by the `import.meta.glob` in `SpriteAtlas.ts` — no
registration step. (If you add a sheet folder *outside* `items/` or `world/interactable-objects/`, extend the
glob patterns there.)

**Per-sheet JSON format** (e.g. `items/weapons.json`):
```json
{
  "image": "/sprites/items/weapons.png",
  "size": { "w": 32, "h": 32 },
  "frames": {
    "pistol":  { "x": 0,  "y": 0, "w": 16, "h": 16 },
    "shotgun": { "x": 16, "y": 0, "w": 16, "h": 16 }
  }
}
```
Frame coordinates are pixel offsets into the sheet PNG. To add a sprite, place it on the sheet PNG
and add a matching `frames` entry to that sheet's `.json` — no central atlas to regenerate.

---

## Adding an Item

**1. Add the sprite to a sheet**

Paint the 16×16 sprite onto the appropriate category sheet PNG in
`src/assets/sprites/items/` (e.g. `weapons.png`), then add a matching entry to that sheet's
sibling `.json` under `frames`, giving the frame name and its pixel `x`/`y`/`w`/`h` on the sheet:
```json
"my-item": { "x": 16, "y": 16, "w": 16, "h": 16 }
```
If the sprite doesn't fit the sheet's current `size`, enlarge the PNG and bump `size` in the JSON.

The **frame name** is whatever key you choose here (e.g. `'my-item'`) — it's what the item definition
references via its `sprite` field.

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
  sprite: 'my-item',
  droppable: true,
  consumable: false,
  stackable: true,
  maxStack: 10,
  metadata: { rarity: Rarity.COMMON },
},
```

The `sprite` field is the **atlas frame name** (not a file path).

Key `metadata` fields: `rarity`, `attackStat`, `attackCooldown`, `healAmount`, `ammoType`, `weaponType`, `fireSound`.

**Rarity variants (weapons/melee):** create one `ItemId` per rarity tier (`MY_WEAPON`, `MY_WEAPON_RARE`, `MY_WEAPON_EPIC`, `MY_WEAPON_LEGENDARY`) and use the `makeWeapon` / `makeMelee` helpers already in the file.

---

## Adding an Enemy

**1. Add sprite sheets**

Create a folder `src/assets/sprites/entities/enemy/<name>/` with these files (matching the naming exactly):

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
  sprite: '/sprites/entities/enemy/my-enemy/',
  attackSprite: '/sprites/entities/enemy/my-enemy/16x16 Attack-Sheet.png',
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

**1. Add sprites to a sheet**

Paint the closed/open sprite pair onto the appropriate category sheet PNG in
`src/assets/sprites/world/interactable-objects/` (e.g. `containers.png`), then add matching entries to that
sheet's sibling `.json` under `frames`, each with its pixel `x`/`y`/`w`/`h`:
```json
"my-crate-closed": { "x": 0,  "y": 0, "w": 16, "h": 16 },
"my-crate-open":   { "x": 16, "y": 0, "w": 16, "h": 16 }
```
Frame names follow the pattern `my-crate-closed` / `my-crate-open`.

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
  durability: 50,
  minState: MapObjectState.DAMAGED,
  destroyedBehavior: DestroyedBehavior.PERSIST,
  interactAction: 'attack',
  lootTable: [
    { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
  ],
  sprites: {
    [MapObjectState.INTACT]: 'my-crate-closed',
    [MapObjectState.DAMAGED]: 'my-crate-open',
  },
  fallbackColor: { intact: 0xffffff, damaged: 0xcccccc },
  tileHeight: 1,
  interactSound: '/sfx/interact/wood-break.wav',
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

## World Map (Minimap)

The in-game world map is **generated at build time** from the map JSON files — no hand-authored
pin positions. The generator reads every `src/assets/maps/*.json`, resolves each tile GID to its
tileset region, averages the 16×16 pixel block to a single color, and composites all rooms into
one world PNG positioned by their `globalPosistion` fields.

**Generated artifacts** (committed, regenerated on build):
- `src/assets/maps/world-minimap.png` — composite world image (1 tile = 1 pixel)
- `src/assets/maps/world-minimap.json` — manifest with per-room pin coordinates and rects

**Regenerating:** `npm run gen:map` (also runs automatically before `npm run build` via `prebuild`).

**Scale knob:** `TILES_PER_PIXEL` at the top of `scripts/gen-minimap.mjs` — default `1` means
each tile becomes 1 output pixel.

**Key files:**
- `scripts/gen-minimap.mjs` — the build-time generator
- `src/ui/MapMenu.ts` — runtime overlay (renders PNG + pins)
- `src/ui/MapData.ts` — manifest loader and type definitions

After editing a map JSON (changing layout, adding a room), re-run `npm run gen:map` to update the
minimap. The generator is idempotent — same inputs produce identical outputs.

---

## Code Conventions

- **Always use enums** for fixed sets of values — never hardcode string literals in comparisons or assignments. If no enum exists yet, create one. Convert `type Foo = 'a' | 'b'` union aliases to `enum Foo { A = 'a', B = 'b' }`.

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

---
