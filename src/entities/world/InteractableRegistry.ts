/**
 * InteractableRegistry — the types, enums and rules of world interactable entities. Every type's data
 * (durability, frames, loot, hints) is YAML: `content/data/world/props/` and `content/data/containers/`,
 * loaded by `src/content/interactables.ts`.
 *
 * Unified durability model:
 *  - All objects have durability. Player interaction or explosions reduce it.
 *  - INTACT (100%) → DAMAGED (50%) → DESTROYED (0%)
 *  - `minState` caps how far player interaction can reduce durability.
 *    e.g. barrels can only be damaged (not destroyed) by punching.
 *  - Explosives ignore `minState` and can fully destroy anything with durability.
 *  - Only objects whose state has changed from INTACT are stored in gameStore.
 */
import { Difficulty, DIFFICULTY_RANK } from './Difficulty';
import { MapObjectState } from './MapObjectState';
import type { Direction } from '../Direction';
import type { VfxEffect } from '../VfxEffect';
import { INTERACTABLES } from '../../content/interactables';

/**
 * One independent loot roll on a container. Every entry is rolled separately, so a
 * container can yield all of its entries, some, or none.
 */
export interface LootEntry {
	itemId: string;
	chance: number;
	minQuantity: number;
	maxQuantity: number;
	/**
	 * Easiest map tier this entry rolls on; absent rolls everywhere. How the stronger medicine
	 * arrives later in the game: one container type serves every area, so the area has to gate it.
	 */
	minDifficulty?: Difficulty;
}

/** Whether `entry` may roll on a map of `difficulty` — the one gate both loot paths share. */
export function lootEntryRollsOn(
	entry: LootEntry,
	difficulty: Difficulty,
): boolean {
	return (
		!entry.minDifficulty ||
		DIFFICULTY_RANK[difficulty] >= DIFFICULTY_RANK[entry.minDifficulty]
	);
}

/**
 * Slots every chest holds. One number for all of them by design — the chest grid is a fixed
 * 6 × 3 window with no scrolling, so a per-type count would immediately need scroll support it
 * does not have. `chestSlots` is still per def, so a bigger chest is a data edit once the grid
 * can scroll.
 */
export const CHEST_SLOTS = 18;

export enum InteractableType {
	/** The plain unlocked door: opens by itself when the player comes in reach. */
	DOOR = 'door',
	METAL_DOOR = 'metal_door',
	INDUSTRIAL_DOOR = 'industrial_door',
	WOODEN_DOOR = 'wooden_door',
	/**
	 * The three item-keyed doors. Each is `INDUSTRIAL_DOOR` with a different `requiresKey`
	 * and refusal line — a lock is which key it names, so these needed no new mechanism and no new
	 * art (all doors share the one south-facing sprite pair).
	 */
	VAULT_DOOR = 'vault_door',
	WAREHOUSE_DOOR = 'warehouse_door',
	LAB_DOOR = 'lab_door',
	DOORWAY = 'doorway',
	/**
	 * Hallways: a DOORWAY threshold set on a hallway opening drawn into the wall itself (the wall sheet's
	 * `opening_*` pieces, no door leaf). HALLWAY_NORTH is the gap in a room's south wall, the floor fading
	 * into the dark (`opening_south_fade`): it faces north, into the room (v1's haunted church way out).
	 * HALLWAY_SOUTH is the corridor gap in a north wall (`opening_corridor` / `_dark` / `_light`): it faces
	 * south. Their `facing` is in content/data/world/props/doors.yaml; see `arrivalTile`.
	 */
	HALLWAY_NORTH = 'hallway_north',
	HALLWAY_SOUTH = 'hallway_south',
	/**
	 * A steel hatch lying flat in the ground, the way down into an authored bunker room
	 * (`CONFIG.bunkers` in .claude/tools/data/maps). Opened by hand, then stepped onto.
	 */
	BUNKER_HATCH = 'bunker_hatch',
	/** The ladder back up out of a bunker room, at the end of its door slot. Walked into. */
	BUNKER_LADDER = 'bunker_ladder',
	/** Slanted wooden double doors in the ground, the way down into a cellar (`hatchType`). As BUNKER_HATCH. */
	CELLAR_HATCH = 'cellar_hatch',
	/** The wooden ladder back up out of a cellar room. As BUNKER_LADDER. */
	CELLAR_LADDER = 'cellar_ladder',
	/** A cast-iron street manhole, the way down into a storm drain (`hatchType`). As BUNKER_HATCH. */
	MANHOLE = 'manhole',
	/** A boarded-up old mine adit in the woods, the way down into the mine (`hatchType`). As CELLAR_HATCH. */
	MINE_ADIT = 'mine_adit',
	/**
	 * Vesper Mine's ways in on the overworld (models/mine-entrances/, `CONFIG.bunkers` 12 in .claude/tools/data/maps).
	 * The portals are 2x2 (`tileWidth` / `tileHeight` 2, instance `width` 2: the bottom row is the door): the timber adit
	 * boarded up and the concrete adit's steel grate are opened by hand like CELLAR_HATCH; the caved portal's crawl gap is
	 * walked into. The shaft collar (2x2, flat) and the ground hatch (1x1) are opened by hand, then stepped onto.
	 */
	MINE_PORTAL_TIMBER = 'mine_portal_timber',
	MINE_PORTAL_CONCRETE = 'mine_portal_concrete',
	MINE_PORTAL_CAVED = 'mine_portal_caved',
	MINE_SHAFT_COLLAR = 'mine_shaft_collar',
	MINE_GROUND_HATCH = 'mine_ground_hatch',
	/** A timber ladder bolted up a one-row ledge face (1x2). Walked into; not placed by the generator yet. */
	MINE_CLIFF_LADDER = 'mine_cliff_ladder',
	/**
	 * A door in a building's EAST or WEST wall (models/side-doors/, the `side-doors` atlas): a 1x2 bump jutting out of the
	 * wall, on the cell just outside the footprint. Opened like DOOR, but approached from the side, so no `wallDoor` grace;
	 * the generator gives each instance its own `sprites` (material set, shape, facing) and an `arrival` beside it.
	 */
	SIDE_DOOR = 'side_door',
	/**
	 * A cave mouth in a rock face (models/cave-entrances/, the `cave-entrances` atlas): 2x2 like the mine portals, walked
	 * into. One type per cliff colour (the ledge-tile-generator's rock and sand); the generator places them as bunker hatches.
	 */
	CAVE_MOUTH_ROCK = 'cave_mouth_rock',
	CAVE_MOUTH_SAND = 'cave_mouth_sand',
	/**
	 * The mine levels' links (models/mine-links/, `CONFIG.interiors.levels` links `mine-*`). MINE_LADDER_UP and
	 * MINE_CAGE_GATE stand in a north-wall slot two cells tall (`tileHeight` 2, the link on the slot's lower cell); the
	 * ladder is walked into, the cage's gate slid up by hand first. MINE_LADDER_HOLE (a grated hole) and MINE_WINZE_HATCH
	 * are opened by hand like TRAPDOOR; MINE_ORE_PASS and MINE_ROPE_DESCENT are open holes, walked onto like FLOOR_HOLE.
	 */
	MINE_LADDER_UP = 'mine_ladder_up',
	MINE_CAGE_GATE = 'mine_cage_gate',
	MINE_LADDER_HOLE = 'mine_ladder_hole',
	MINE_WINZE_HATCH = 'mine_winze_hatch',
	MINE_ORE_PASS = 'mine_ore_pass',
	MINE_ROPE_DESCENT = 'mine_rope_descent',
	/**
	 * MULTI-LEVEL vertical links between an interior and the level above or below it (`CONFIG.interiors.levels`
	 * in .claude/tools/data/maps), each level its own nested map. TRAPDOOR is a plank hatch in an interior
	 * floor, opened by hand like CELLAR_HATCH; the rest are walked onto / into like BUNKER_LADDER.
	 */
	TRAPDOOR = 'trapdoor',
	/** A ragged hole in the floor: stepping in drops the player to the level below. */
	FLOOR_HOLE = 'floor_hole',
	/** A stair well going down, two cells tall: the top step on the link's cell, the flight north of it. */
	STAIRS_DOWN = 'stairs_down',
	/** The foot of a staircase up, in a slot through the north wall. */
	STAIRS_UP = 'stairs_up',
	/**
	 * Floor stairs, one type per shape: `stairs_<down|up>_<facing><length>`. The facing is the way the
	 * player walks onto them, the length 1 or 2 cells along it. A flight always leads to a flight of the
	 * same length facing the other way (.claude/tools/data/maps `lib/stairs.mjs`). The defs are `content/data/world/props/stairs.yaml`.
	 */
	STAIRS_DOWN_N1 = 'stairs_down_n1',
	STAIRS_DOWN_N2 = 'stairs_down_n2',
	STAIRS_DOWN_S1 = 'stairs_down_s1',
	STAIRS_DOWN_S2 = 'stairs_down_s2',
	STAIRS_DOWN_E1 = 'stairs_down_e1',
	STAIRS_DOWN_E2 = 'stairs_down_e2',
	STAIRS_DOWN_W1 = 'stairs_down_w1',
	STAIRS_DOWN_W2 = 'stairs_down_w2',
	STAIRS_UP_N1 = 'stairs_up_n1',
	STAIRS_UP_N2 = 'stairs_up_n2',
	STAIRS_UP_S1 = 'stairs_up_s1',
	STAIRS_UP_S2 = 'stairs_up_s2',
	STAIRS_UP_E1 = 'stairs_up_e1',
	STAIRS_UP_E2 = 'stairs_up_e2',
	STAIRS_UP_W1 = 'stairs_up_w1',
	STAIRS_UP_W2 = 'stairs_up_w2',
	/** A wooden ladder up, in a slot through the north wall. */
	LADDER_UP = 'ladder_up',
	/** A hole in the floor with a ladder going down: a loft's way back down. */
	LADDER_HOLE = 'ladder_hole',
	/** A dug hole in woods/grass with a rough wooden ladder going down. As LADDER_HOLE. */
	LADDER_HOLE_DIRT = 'ladder_hole_dirt',
	/** An open utility shaft in a concrete pad with a steel ladder going down. As LADDER_HOLE. */
	LADDER_HOLE_GRATE = 'ladder_hole_grate',
	/** A surface vent-shaft housing, the way down into the vent crawl network (`hatchType`). As MANHOLE, but standing. */
	VENT_SHAFT = 'vent_shaft',
	/** A louvred wall-vent cover in a slot through the north wall, into or out of the vent crawl network. Pried open, then walked into. */
	WALL_VENT = 'wall_vent',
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
	AMMO_CRATE_STACK = 'ammo_crate_stack',
	SUPPLY_CRATE_STACK = 'supply_crate_stack',
	TOOLBOX = 'toolbox',
	FIRST_AID_KIT = 'first_aid_kit',
	CARDBOARD_BOX_PILE = 'cardboard_box_pile',
	WOODEN_CHEST = 'wooden_chest',
	/**
	 * A 1x2 cabinet against an indoor room's north wall (`tileHeight: 2`, collides on its own cell):
	 * the generator stands it only where a wall is to its north (`CONFIG.containers.northWallTypes`).
	 */
	WOODEN_TALL_CABINET = 'wooden_tall_cabinet',
	METAL_TALL_CABINET = 'metal_tall_cabinet',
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
	/**
	 * A 2x2 diesel generator (`tileWidth` / `tileHeight` 2): broken while INTACT, running once DAMAGED —
	 * the state a repair would set. Non-functional for now: no repair mechanic exists, so nothing
	 * changes its state and it is a solid static object.
	 */
	GENERATOR = 'generator',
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
	/** No input — opens by itself the first time the player is in reach (unlocked doors). */
	AUTO_OPEN = 'auto_open',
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
/** A map link's front: the side the player stands on to use it, and lands on coming in through it. See `arrivalTile`. */
export type Facing = 'north' | 'south' | 'east' | 'west';

export interface InteractableDef {
	type: InteractableType;
	durability: number;
	minState: MapObjectState;
	destroyedBehavior: DestroyedBehavior;
	removesColliderOnDamage?: boolean;
	/** A door set in a south-facing wall run: its transition zone is padded so the player need not line up exactly. See `DOOR_GRACE`. */
	wallDoor?: boolean;
	/** Shrinks the transition trigger by this many tiles on every side. See `TransitionZone.inset`. */
	triggerInset?: number;
	/** The side a map link faces (content/data/world/props `facing`); absent = no front (a hatch, a hole). See `arrivalTile`. */
	facing?: Facing;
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
	 * Bullets pass through this object's collider — a chain-link fence, not a crate.
	 * Absent means bullets stop on it.
	 */
	bulletCanPenetrate?: boolean;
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
	 * `InteractableType`, so making a barrel a chest is moving its YAML entry into `containers/`. The number is how many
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
	 * the file that holds the pixels it has to agree with rather than in the YAML def. See
	 * `FrameDef.solid` in `SpriteAtlas`, and `outdoor-walls.json` for the tile equivalent.
	 *
	 * A frame with no `solid` blocks its whole cell, which is why a door and a crate need no
	 * entry at all. Resolution is per DRAWN frame, so an open barrel may block a different
	 * footprint from a closed one with no code change.
	 */
	sprites: {
		[MapObjectState.INTACT]: string;
		[MapObjectState.DAMAGED]: string;
	};
	/**
	 * Outlined in white while the player is in reach, so the object telegraphs that it can be
	 * interacted with. The rim is traced from the drawn frame at runtime (see SpriteOutline),
	 * never painted into the art; omitted means no highlight. Instances with a `destination` are
	 * always outlined, so doors, stairs, ladders and portals need not set this.
	 */
	highlight?: boolean;
	/**
	 * Lies flat in the ground, so it draws in the depth layer at the top of its cell — under
	 * every entity that stands in it — rather than loose in the world container, where its
	 * highlight rim ends up hidden.
	 */
	flat?: boolean;
	fallbackColor: { intact: number; damaged: number };
	tileHeight: number;
	/** Cells wide, drawn east from the instance's cell (its colliders are the frame's `solid`). */
	tileWidth: number;
	interactSound: string;
	/**
	 * The debris burst played at the object's centre each time a hit takes it a step down
	 * (INTACT → DAMAGED → DESTROYED). Absent for doors, hatches and chests, which open rather
	 * than break apart.
	 */
	smashEffect?: VfxEffect;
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
	 * Pins where a player coming IN through this door lands — the tile just inside it, on this map — when
	 * they arrive from `destination`. The game looks up the destination map's door back (the one whose
	 * `destination` is the map just left); without a pin it lands them one step out from the door's
	 * `facing`, or beside a front-less link. Must not overlap the door itself, or the player bounces
	 * straight back. See `arrivalTile`.
	 */
	arrival?: { x: number; y: number };
	/** This instance's front, overriding its type's `facing` (a side door's east or west). See `arrivalTile`. */
	facing?: Facing;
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
	 * a two-storey building, where the standard door's roof-edge strip would draw mid-wall, and one
	 * for a container facing away from the south (its frames are `<type>-<state>-<facing>`).
	 */
	sprites?: Partial<InteractableDef['sprites']>;
}

/**
 * Every interactable type's definition, loaded from `content/data/world/props/` and
 * `content/data/containers/` (src/content/interactables.ts). `interactables.test.ts` keeps the YAML
 * and the `InteractableType` enum in sync, so every key below has a def.
 */
export const INTERACTABLE_DEFS = INTERACTABLES as Record<
	InteractableType,
	InteractableDef
>;
