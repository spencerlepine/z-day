/**
 * InteractableRegistry — definitions for world interactable entities.
 *
 * Unified durability model:
 *  - All objects have durability. Player interaction or explosions reduce it.
 *  - INTACT (100%) → DAMAGED (50%) → DESTROYED (0%)
 *  - `minState` caps how far player interaction can reduce durability.
 *    e.g. barrels can only be damaged (not destroyed) by punching.
 *  - Explosives ignore `minState` and can fully destroy anything with durability.
 *  - Only objects whose state has changed from INTACT are stored in gameStore.
 */
import { MapObjectState } from '../../state/gameStore';
import { ItemId } from '../items/ItemRegistry';
import type { Direction } from '../Direction';

/**
 * One independent loot roll on a container. Every entry is rolled separately, so a
 * container can yield all of its entries, some, or none.
 */
export interface LootEntry {
  itemId: string;
  chance: number;
  minQuantity: number;
  maxQuantity: number;
}

/**
 * Slots every chest holds. One number for all of them by design — the chest grid is a fixed
 * 6 × 3 window with no scrolling, so a per-type count would immediately need scroll support it
 * does not have. `chestSlots` is still per def, so a bigger chest is a data edit once the grid
 * can scroll.
 */
export const CHEST_SLOTS = 18;

export enum InteractableType {
  METAL_DOOR = 'metal_door',
  INDUSTRIAL_DOOR = 'industrial_door',
  WOODEN_DOOR = 'wooden_door',
  /**
   * The three collectible-keyed doors. Each is `INDUSTRIAL_DOOR` with a different `requiresKey`
   * and refusal line — a lock is which key it names, so these needed no new mechanism and no new
   * art (all doors share the one south-facing sprite pair).
   */
  VAULT_DOOR = 'vault_door',
  WAREHOUSE_DOOR = 'warehouse_door',
  LAB_DOOR = 'lab_door',
  DOORWAY = 'doorway',
  /**
   * An invisible area transition: the rectangle a forest border's trail opening hands the player on
   * to the next chunk through. Its size is instance data (`MapInteractable.width` / `height`), so a
   * 4-tile opening is one trigger, not four.
   */
  AREA_EXIT = 'area_exit',
  METAL_BOX = 'metal_box',
  WOODEN_BARREL = 'wooden_barrel',
  METAL_BARREL = 'metal_barrel',
  WOODEN_CRATE = 'wooden_crate',
  METAL_CRATE = 'metal_crate',
  FENCE_GATE = 'fence_gate',
  METAL_FENCE_TL = 'metal_fence_tl',
  METAL_FENCE_T = 'metal_fence_t',
  METAL_FENCE_TR = 'metal_fence_tr',
  METAL_FENCE_L = 'metal_fence_l',
  METAL_FENCE_C = 'metal_fence_c',
  METAL_FENCE_R = 'metal_fence_r',
  METAL_FENCE_BL = 'metal_fence_bl',
  METAL_FENCE_B = 'metal_fence_b',
  METAL_FENCE_BR = 'metal_fence_br',
  WOODEN_SIGN = 'wooden_sign',
}

/** What happens to the sprite once an object reaches DESTROYED. */
export enum DestroyedBehavior {
  /** Sprite and collider are deleted — the tile becomes empty floor. */
  REMOVE = 'remove',
  /** Sprite stays as visible wreckage (e.g. a smashed barrel). */
  PERSIST = 'persist',
}

/** Which input the object responds to, and the flavour of that interaction. */
export enum InteractAction {
  /** Attack key — damages the object (breaking crates, prying doors). */
  ATTACK = 'attack',
  /** Use key — consumes a required key item to open. */
  CONSUME = 'consume',
  /** Attack key — opens a dialog instead of dealing damage (signs, NPCs). */
  DIALOG = 'dialog',
}

/**
 * Definition of one interactable type.
 *
 * `durability` is the object's full health; `minState` caps how far *player*
 * interaction can reduce it (explosions ignore the cap). `removesColliderOnDamage`
 * makes the object walkable once damaged — this is what turns an opened door or cut
 * gate into a passage. `narrowInteract` requires the player to face the object.
 * `requiresInventory` names an item the player must carry — carrying it anywhere in the
 * inventory is enough, exactly like `requiresKey`, and the item never has to be equipped.
 * `tileHeight` lets an object render
 * taller than one tile while still occupying a single tile of collision.
 */
export interface InteractableDef {
  type: InteractableType;
  durability: number;
  minState: MapObjectState;
  destroyedBehavior: DestroyedBehavior;
  removesColliderOnDamage?: boolean;
  /**
   * Never blocks and is a map transition from the moment it spawns — no opening, no damage state,
   * no key. A threshold rather than a door.
   *
   * This exists because every other door here is a SPRITE that faces south, which forces the player
   * to approach it from one side and forces the map to keep walkable floor below it. A threshold has
   * no facing at all, so it can be walked onto from any direction — which is the only way a corridor
   * running east-west can lead anywhere. `InteractableSystem.rebuildCaches` reads this to publish the
   * transition regardless of state and to skip the collider entirely.
   *
   * It still needs a `destination`, like any other door: without one it is an ordinary floor tile.
   */
  alwaysOpen?: boolean;
  /**
   * Draws nothing and is never an object the player meets — no sprite, no collider, no reach, no
   * hint, no explosion damage: only the transition rectangle it declares (`MapInteractable.width` /
   * `height`). Only meaningful with `alwaysOpen`. `InteractableSystem.spawnForChunk` keeps these out
   * of its interactive list entirely, so no interaction path has to know they exist.
   */
  invisible?: boolean;
  requiresInventory?: string;
  requiresKey?: string;
  /**
   * A strong bullet (`_strongBullet` ammo, a mounted .50 cal) passes through this object's
   * collider — a chain-link fence, not a crate. Ordinary rounds still stop on it.
   */
  strongBulletCanPenetrate?: boolean;
  interactAction?: InteractAction;
  narrowInteract?: boolean;
  unableToInteractText?: string;
  /** Label shown in the world tooltip when the player is near this object (e.g. 'to open'). */
  hintLabel?: string;
  lootTable?: LootEntry[];
  /**
   * Turns this type into a **chest**: an object with its own stored inventory that the player
   * opens, rather than one that scatters its loot on the floor when smashed.
   *
   * Its presence is the whole switch — nothing anywhere compares against a specific
   * `InteractableType`, so making a barrel a chest is this one line. The number is how many
   * slots the chest holds; it is derivable from here and so is deliberately **not** persisted
   * (see `chestContents` in `gameStore`).
   *
   * Two things follow for a def that declares it, both in `InteractableSystem`:
   *  - `lootTable` no longer spawns ground drops. It is rolled once, lazily, into the chest's
   *    persisted contents on first open, and opening the chest UI is the only loot path.
   *  - the object stays interactable after it has been opened, since an emptied chest is still
   *    a chest. Everything else on the def (durability, `requiresInventory`, the sprite pair)
   *    keeps its ordinary meaning: the state change is what swaps the closed art for the open art.
   */
  chestSlots?: number;
  /**
   * The chest's open/close pair, so a chest and a cabinet can sound different. Deliberately
   * here rather than in `SCREEN_AUDIO`, which is keyed by `ScreenId` and could therefore only
   * ever hold one sound for the whole overlay. `interactSound` is untouched — it is still what
   * plays when the lid is pried.
   */
  chestSounds?: { open: string; close: string };
  /**
   * The tooltip label once the chest has been opened, when "to pry open" is no longer true.
   * Falls back to `hintLabel`, so a chest that never locks in the first place needs neither.
   */
  chestOpenHintLabel?: string;
  /**
   * The art. There is deliberately NO collider field beside these: what an interactable
   * blocks is authored as `solid` on the frame in its atlas JSON, so a hitbox is tuned in
   * the file that holds the pixels it has to agree with rather than in this registry. See
   * `FrameDef.solid` in `SpriteAtlas`, and `outdoor-walls.json` for the tile equivalent.
   *
   * A frame with no `solid` blocks its whole cell, which is why a door and a crate need no
   * entry at all. Resolution is per DRAWN frame, so an open barrel may block a different
   * footprint from a closed one with no code change.
   */
  sprites: {
    [MapObjectState.INTACT]: string;
    [MapObjectState.DAMAGED]: string;
    /**
     * White-outlined copy of the INTACT frame, drawn while the player is in reach so the
     * object telegraphs that it can be interacted with. Baked by
     * `tools/generate-highlights/generate-highlights.py`; omitted means no highlight.
     */
    highlight?: string;
  };
  fallbackColor: { intact: number; damaged: number };
  tileHeight: number;
  interactSound: string;
  _migrationStatus?: string;
}

/**
 * One placed instance of an interactable, as authored in a map JSON's
 * `interactables` array. `x`/`y` are tile coordinates and `id` must be unique
 * within the map — it keys the object's damage state in the save. `destination`
 * turns an opened door into a map transition.
 */
export interface MapInteractable {
  id: string;
  type: InteractableType;
  x: number;
  y: number;
  requiresKey?: string;
  destination?: string;
  /**
   * The transition's size in tiles, right and down from (`x`, `y`). Read only for an `alwaysOpen`
   * transition (an `AREA_EXIT` above all); absent means 1. See `transitionZoneOf`.
   */
  width?: number;
  height?: number;
  /**
   * Where a player coming IN through this door lands — the tile just inside it, on this map — when
   * they arrive from `destination`. The game looks up the destination map's door back (the one whose
   * `destination` is the map just left) and reads this off it; a door without one lands the player
   * on the map's `spawnX`/`spawnY`. Must not overlap the door itself, or the player bounces straight
   * back. See `arrivalTile`.
   */
  arrival?: { x: number; y: number };
  /** The way a player landing on `arrival` faces: into the map, away from this door. */
  arrivalFacing?: Direction;
  /**
   * Text shown when this instance is read, one page per entry. Authored per map instance (the
   * generator writes a sign's copy), and rendered by `DialogOverlay` in the same box a conversation
   * uses — a sign is a conversation with nobody in it, so there is no portrait here by design.
   */
  dialog?: { pages: string[] };
  /**
   * Per-instance replacements for the def's frames, for an instance whose surroundings need
   * different art from the same object. The generator writes one for a door in the bottom row of
   * a two-storey building, where the standard door's roof-edge strip would draw mid-wall.
   * Replace `highlight` along with `INTACT`, or the old frame comes back while in reach.
   */
  sprites?: Partial<InteractableDef['sprites']>;
}


/**
 * The collectible-keyed doors, one def per (type, key) pair.
 *
 * A table because a lock is entirely described by the key it names: everything else — durability,
 * the shared sprite pair, the CONSUME action that auto-unlocks on approach — is the industrial
 * door's behaviour, which these deliberately inherit rather than restate. A fourth lock is a row
 * here plus an `InteractableType`, and no code anywhere reads these types by name.
 */
type KeyedDoorType =
  | InteractableType.VAULT_DOOR
  | InteractableType.WAREHOUSE_DOOR
  | InteractableType.LAB_DOOR;

function keyedDoorDefs(): Record<KeyedDoorType, InteractableDef> {
  const doors: [KeyedDoorType, ItemId, string][] = [
    [InteractableType.VAULT_DOOR, ItemId.VAULT_DOOR_KEY, 'The vault is sealed'],
    [InteractableType.WAREHOUSE_DOOR, ItemId.WAREHOUSE_DOOR_KEY, 'The loading bay is locked'],
    [InteractableType.LAB_DOOR, ItemId.LAB_DOOR_KEY, 'The lab is sealed'],
  ];
  // Cast because `Object.fromEntries` widens its keys to `string`; the tuple list above is what
  // actually guarantees all three are present, and the annotation is what makes a missing one an
  // error at `INTERACTABLE_DEFS`.
  return Object.fromEntries(doors.map(([type, key, refusal]) => [type, {
    type,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresKey: key,
    interactAction: InteractAction.CONSUME,
    hintLabel: 'to open',
    unableToInteractText: refusal,
    sprites: {
      [MapObjectState.INTACT]: 'door-south-closed',
      [MapObjectState.DAMAGED]: 'door-south-open',
      highlight: 'door-south-closed-highlight',
    },
    fallbackColor: { intact: 0x4a4a4a, damaged: 0x333333 },
    tileHeight: 1,
    interactSound: '/sfx/world/door-open.wav',
  }])) as Record<KeyedDoorType, InteractableDef>;
}

export const INTERACTABLE_DEFS: Record<InteractableType, InteractableDef> = {
  // ── Doors ──
  // All three door types share ONE sprite pair, `door-south-closed` / `door-south-open`, from
  // `world/objects/building-and-door.json`. There is only south-facing door art, so a door is
  // only ever drawn in a south-facing wall run; the map generator enforces that when placing
  // them. The types still differ in how you get through one — a crowbar, a key, or brute force —
  // which is the part that matters to the player. Per-material door art can reintroduce
  // per-type sprites later without touching anything else here.
  [InteractableType.METAL_DOOR]: {
    type: InteractableType.METAL_DOOR,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresInventory: ItemId.CROWBAR,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to pry open',
    sprites: {
      [MapObjectState.INTACT]: 'door-south-closed',
      [MapObjectState.DAMAGED]: 'door-south-open',
      highlight: 'door-south-closed-highlight',
    },
    fallbackColor: { intact: 0x6b6b6b, damaged: 0x4a4a4a },
    tileHeight: 1,
    interactSound: '/sfx/world/door-open.wav',

  },
  [InteractableType.INDUSTRIAL_DOOR]: {
    type: InteractableType.INDUSTRIAL_DOOR,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresKey: ItemId.DOOR_KEY,
    interactAction: InteractAction.CONSUME,
    hintLabel: 'to open',
    unableToInteractText: 'I need a key',
    sprites: {
      [MapObjectState.INTACT]: 'door-south-closed',
      [MapObjectState.DAMAGED]: 'door-south-open',
      highlight: 'door-south-closed-highlight',
    },
    fallbackColor: { intact: 0x4a4a4a, damaged: 0x333333 },
    tileHeight: 1,
    interactSound: '/sfx/world/door-open.wav',

  },
  // The three keyed doors. Built from a table rather than written out three times: they differ
  // only in the key they demand and the line they refuse with, and spelling out three near-copies
  // of the industrial door is exactly how the two would drift apart.
  ...keyedDoorDefs(),
  /**
   * A doorway threshold — the floor tile at the end of a passage that leads to another map.
   *
   * Deliberately NOT a door: no open/closed state, no durability that matters, no key, no highlight
   * and no `interactAction`, so it never claims a key press and never appears in a hint. Walking onto
   * it is the whole interaction. `intactInReach` is the single gate every interaction goes through and
   * it filters on `interactAction`, so leaving that off is what makes this inert to input.
   *
   * `durability` and `minState` are the shape `InteractableDef` requires rather than anything that
   * runs: with `alwaysOpen` set, nothing damages this and its state is never read. `interactSound` is
   * required by the type too and never plays, for the same reason.
   */
  [InteractableType.DOORWAY]: {
    type: InteractableType.DOORWAY,
    durability: 1,
    minState: MapObjectState.INTACT,
    // PERSIST for the same reason WOODEN_DOOR uses it: the entry has to stay alive, because
    // `getOpenedDoorsWithDestination` reads the surviving instance to find the `destination`.
    destroyedBehavior: DestroyedBehavior.PERSIST,
    alwaysOpen: true,
    sprites: {
      [MapObjectState.INTACT]: 'doorway-floor',
      [MapObjectState.DAMAGED]: 'doorway-floor',
    },
    fallbackColor: { intact: 0xe8e7ed, damaged: 0xe8e7ed },
    tileHeight: 1,
    interactSound: '/sfx/world/door-open.wav',
  },
  /**
   * A trail's exit — an invisible rectangle across a forest border's opening, a few tiles out from
   * the playable edge, with the path and the trees carrying on past it. Overlapping any of it is the
   * transition; there is no key, as on a threshold (an open trail is not a door). As DOORWAY, the
   * durability, sprites and sound are shape the def requires, never read: `invisible` keeps it off
   * every drawing and interaction path.
   */
  [InteractableType.AREA_EXIT]: {
    type: InteractableType.AREA_EXIT,
    durability: 1,
    minState: MapObjectState.INTACT,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    alwaysOpen: true,
    invisible: true,
    sprites: {
      [MapObjectState.INTACT]: 'doorway-floor',
      [MapObjectState.DAMAGED]: 'doorway-floor',
    },
    fallbackColor: { intact: 0xe8e7ed, damaged: 0xe8e7ed },
    tileHeight: 1,
    interactSound: '/sfx/world/door-open.wav',
  },
  [InteractableType.WOODEN_DOOR]: {
    type: InteractableType.WOODEN_DOOR,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    // PERSIST, not REMOVE: a smashed door has to stay as the open-doorway sprite. It also has
    // to keep its entry alive, because `getOpenedDoorsWithDestination` reads the surviving
    // instance to find the `destination` — a removed door would render nothing and, worse,
    // silently stop being a map transition.
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to smash',
    sprites: {
      [MapObjectState.INTACT]: 'door-south-closed',
      [MapObjectState.DAMAGED]: 'door-south-open',
      highlight: 'door-south-closed-highlight',
    },
    fallbackColor: { intact: 0xa0522d, damaged: 0x654321 },
    tileHeight: 1,
    interactSound: '/sfx/world/wood-break.wav',

  },
  [InteractableType.METAL_BOX]: {
    type: InteractableType.METAL_BOX,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to pry open',
    chestSlots: CHEST_SLOTS,
    chestOpenHintLabel: 'to search',
    chestSounds: {
      open: '/sfx/world/container-open.wav',
      // TODO-HUMAN-ADD-SFX: stand-in — there is no chest-close recording, so the inventory's
      // close sound covers it. A distinct one is a human task; nothing here changes when it lands.
      close: '/sfx/ui/inventory-close.wav',
    },
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 30 },
      { itemId: ItemId.AMMO_12G, chance: 0.4, minQuantity: 4, maxQuantity: 12 },
      { itemId: ItemId.BANDAGE, chance: 0.6, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.GLOCK, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-box-closed',
      [MapObjectState.DAMAGED]: 'grayscale-box-open',
      highlight: 'grayscale-box-closed-highlight',
    },
    fallbackColor: { intact: 0x556b2f, damaged: 0x3b4a23 },
    tileHeight: 1,
    interactSound: '/sfx/world/container-open.wav',

  },
  [InteractableType.WOODEN_BARREL]: {
    type: InteractableType.WOODEN_BARREL,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to smash',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.6, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.POTATO, chance: 0.5, minQuantity: 1, maxQuantity: 1 },
      { itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 5, maxQuantity: 10 },
      { itemId: ItemId.AMMO_22LR, chance: 0.5, minQuantity: 10, maxQuantity: 20 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-barrel-closed',
      [MapObjectState.DAMAGED]: 'grayscale-barrel-open',
      highlight: 'grayscale-barrel-closed-highlight',
    },
    fallbackColor: { intact: 0x8b6914, damaged: 0x5c4a0e },
    tileHeight: 1,
    interactSound: '/sfx/world/barrel-break.wav',

  },
  [InteractableType.METAL_BARREL]: {
    type: InteractableType.METAL_BARREL,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to pry open',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.6, minQuantity: 5, maxQuantity: 15 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_12G, chance: 0.3, minQuantity: 2, maxQuantity: 8 },
      { itemId: ItemId.AMMO_44MAG, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-barrel-closed',
      [MapObjectState.DAMAGED]: 'grayscale-barrel-open',
      highlight: 'grayscale-barrel-closed-highlight',
    },
    fallbackColor: { intact: 0x5a5a5a, damaged: 0x3d3d3d },
    tileHeight: 1,
    interactSound: '/sfx/world/container-open.wav',

  },
  [InteractableType.WOODEN_CRATE]: {
    type: InteractableType.WOODEN_CRATE,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to smash',
    lootTable: [
      { itemId: ItemId.BREAD, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.POTATO, chance: 0.4, minQuantity: 1, maxQuantity: 1 },
      { itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
      { itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
      { itemId: ItemId.AMMO_22LR, chance: 0.4, minQuantity: 8, maxQuantity: 16 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-box-closed',
      [MapObjectState.DAMAGED]: 'grayscale-box-open',
      highlight: 'grayscale-box-closed-highlight',
    },
    fallbackColor: { intact: 0x9b7b3a, damaged: 0x6b5528 },
    tileHeight: 1,
    interactSound: '/sfx/world/wood-break.wav',

  },
  [InteractableType.METAL_CRATE]: {
    type: InteractableType.METAL_CRATE,
    durability: 100,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    requiresInventory: ItemId.CROWBAR,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to pry open',
    lootTable: [
      { itemId: ItemId.AMMO_9MM, chance: 0.7, minQuantity: 10, maxQuantity: 25 },
      { itemId: ItemId.AMMO_12G, chance: 0.5, minQuantity: 4, maxQuantity: 10 },
      { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 3 },
      { itemId: ItemId.AMMO_44MAG, chance: 0.4, minQuantity: 5, maxQuantity: 12 },
      { itemId: ItemId.SHOTGUN, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
    ],
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-box-closed',
      [MapObjectState.DAMAGED]: 'grayscale-box-open',
      highlight: 'grayscale-box-closed-highlight',
    },
    fallbackColor: { intact: 0x4a5a4a, damaged: 0x333d33 },
    tileHeight: 1,
    interactSound: '/sfx/world/container-open.wav',

  },
  [InteractableType.FENCE_GATE]: {
    type: InteractableType.FENCE_GATE,
    durability: 50,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    removesColliderOnDamage: true,
    requiresInventory: ItemId.WIRE_CUTTERS,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to cut',
    narrowInteract: true,
    strongBulletCanPenetrate: true,
    // TODO-HUMAN-ADD-ART: no grayscale gate art exists, so both states borrow the plain fence
    // run. The gate reads as a section of fence until then, which is why the generator no
    // longer places one — a fence enclosure gets an open gap instead (see
    // `placeFenceEnclosure`). This definition is kept for when the art and the open/close
    // behaviour land; nothing on a map references it today.
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-fence-b',
      [MapObjectState.DAMAGED]: 'grayscale-fence-b',
    },
    fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
    tileHeight: 1,
    interactSound: '/sfx/world/wire-cut.wav',

  },
  [InteractableType.METAL_FENCE_TL]: makeFenceDef(InteractableType.METAL_FENCE_TL, 'tl'),
  [InteractableType.METAL_FENCE_T]: makeFenceDef(InteractableType.METAL_FENCE_T, 't'),
  [InteractableType.METAL_FENCE_TR]: makeFenceDef(InteractableType.METAL_FENCE_TR, 'tr'),
  [InteractableType.METAL_FENCE_L]: makeFenceDef(InteractableType.METAL_FENCE_L, 'l'),
  [InteractableType.METAL_FENCE_C]: makeFenceDef(InteractableType.METAL_FENCE_C, 'c'),
  [InteractableType.METAL_FENCE_R]: makeFenceDef(InteractableType.METAL_FENCE_R, 'r'),
  [InteractableType.METAL_FENCE_BL]: makeFenceDef(InteractableType.METAL_FENCE_BL, 'bl'),
  [InteractableType.METAL_FENCE_B]: makeFenceDef(InteractableType.METAL_FENCE_B, 'b'),
  [InteractableType.METAL_FENCE_BR]: makeFenceDef(InteractableType.METAL_FENCE_BR, 'br'),
  [InteractableType.WOODEN_SIGN]: {
    type: InteractableType.WOODEN_SIGN,
    durability: 9999,
    minState: MapObjectState.INTACT,
    destroyedBehavior: DestroyedBehavior.PERSIST,
    interactAction: InteractAction.DIALOG,
    hintLabel: 'to read',
    narrowInteract: true,
    sprites: {
      [MapObjectState.INTACT]: 'grayscale-sign',
      [MapObjectState.DAMAGED]: 'grayscale-sign',
      highlight: 'grayscale-sign-highlight',
    },
    fallbackColor: { intact: 0x8b6914, damaged: 0x8b6914 },
    tileHeight: 1,
    interactSound: '/sfx/world/door-open.wav',

  },
};

/**
 * Builds a fence-segment definition. Every segment behaves identically — cut with
 * wire cutters while facing it, then removed entirely — and differs only in which
 * sprite variant it draws, so `variant` is just the atlas frame suffix (`tl`, `t`, `c`, …).
 * Where each one blocks is `solid` on that frame in `grayscale-fence.json`, which is why all
 * nine share one definition body.
 *
 * DAMAGED reuses the intact frame: the grayscale art has no cut variant yet, and the
 * cut is already legible from the collider dropping out. Give it its own frame when
 * damaged art lands.
 */
function makeFenceDef(type: InteractableType, variant: string): InteractableDef {
  return {
    type,
    durability: 25,
    minState: MapObjectState.DAMAGED,
    destroyedBehavior: DestroyedBehavior.REMOVE,
    requiresInventory: ItemId.WIRE_CUTTERS,
    interactAction: InteractAction.ATTACK,
    hintLabel: 'to cut',
    narrowInteract: true,
    strongBulletCanPenetrate: true,
    sprites: {
      [MapObjectState.INTACT]: `grayscale-fence-${variant}`,
      [MapObjectState.DAMAGED]: `grayscale-fence-${variant}`,
    },
    fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
    tileHeight: 1,
    interactSound: '/sfx/world/wire-cut.wav',

  };
}
