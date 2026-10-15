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
import { Difficulty, DIFFICULTY_RANK } from './Difficulty';
import { MapObjectState } from './MapObjectState';
import { ItemId } from '../items/ItemRegistry';
import type { Direction } from '../Direction';
import { VfxEffect } from '../VfxEffect';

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
	 * same length facing the other way (.claude/tools/data/maps `lib/stairs.mjs`). See `stairDefs`.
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
	/** Cells wide, drawn east from the instance's cell (its colliders are the frame's `solid`); absent means 1. */
	tileWidth?: number;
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
	 * a two-storey building, where the standard door's roof-edge strip would draw mid-wall, and one
	 * for a container facing away from the south (its frames are `<type>-<state>-<facing>`).
	 */
	sprites?: Partial<InteractableDef['sprites']>;
}

/**
 * The item-keyed doors, one def per (type, key) pair.
 *
 * A table because a lock is entirely described by the key it names: everything else — durability,
 * the CONSUME action that auto-unlocks on approach — is the industrial
 * door's behaviour, which these deliberately inherit rather than restate. A fourth lock is a row
 * here plus an `InteractableType`, and no code anywhere reads these types by name.
 */
type KeyedDoorType =
	| InteractableType.VAULT_DOOR
	| InteractableType.WAREHOUSE_DOOR
	| InteractableType.LAB_DOOR;

function keyedDoorDefs(): Record<KeyedDoorType, InteractableDef> {
	const doors: [KeyedDoorType, ItemId, string][] = [
		[InteractableType.VAULT_DOOR, ItemId.VAULT_KEY_CARD, 'The vault is sealed'],
		[
			InteractableType.WAREHOUSE_DOOR,
			ItemId.WAREHOUSE_KEY_CARD,
			'The loading bay is locked',
		],
		[InteractableType.LAB_DOOR, ItemId.LAB_KEY_CARD, 'The lab is sealed'],
	];
	// Cast because `Object.fromEntries` widens its keys to `string`; the tuple list above is what
	// actually guarantees all three are present, and the annotation is what makes a missing one an
	// error at `INTERACTABLE_DEFS`.
	return Object.fromEntries(
		doors.map(([type, key, refusal]) => [
			type,
			{
				type,
				durability: 100,
				minState: MapObjectState.DAMAGED,
				destroyedBehavior: DestroyedBehavior.PERSIST,
				removesColliderOnDamage: true,
				requiresKey: key,
				interactAction: InteractAction.CONSUME,
				hintLabel: 'to open',
				unableToInteractText: refusal,
				highlight: true,
				sprites: {
					[MapObjectState.INTACT]: `doors-type-${type}-closed`,
					[MapObjectState.DAMAGED]: `doors-type-${type}-open`,
				},
				fallbackColor: { intact: 0x4a4a4a, damaged: 0x333333 },
				tileHeight: 1,
				interactSound: '/audio/sfx/world/door-metal.ogg',
			},
		]),
	) as Record<KeyedDoorType, InteractableDef>;
}

/** The floor stair types, one def per (direction, facing, length) — see `InteractableType.STAIRS_DOWN_N1`. */
type StairType = `stairs_${'down' | 'up'}_${'n' | 's' | 'e' | 'w'}${1 | 2}`;

/**
 * The floor stair defs. A vertical flight of 2 is drawn up from its cell like STAIRS_DOWN, a horizontal one
 * east from it. The north-facing flight of 2 down draws STAIRS_DOWN's frame; the rest draw their own
 * `stairs-<kind>-<facing><length>` frames from the `vertical-links` atlas (.claude/tools/art/world/props).
 */
function stairDefs(): Record<StairType, InteractableDef> {
	const defs: [StairType, InteractableDef][] = [];
	for (const kind of ['down', 'up'] as const) {
		for (const facing of ['n', 's', 'e', 'w'] as const) {
			for (const length of [1, 2] as const) {
				const type = `stairs_${kind}_${facing}${length}` as StairType;
				const vertical = facing === 'n' || facing === 's';
				const frame =
					type === InteractableType.STAIRS_DOWN_N2
						? 'stairs-down'
						: `stairs-${kind}-${facing}${length}`;
				defs.push([
					type,
					{
						type: type as unknown as InteractableType,
						durability: 1,
						minState: MapObjectState.INTACT,
						destroyedBehavior: DestroyedBehavior.PERSIST,
						alwaysOpen: true,
						flat: true,
						triggerInset: 0.25,
						sprites: {
							[MapObjectState.INTACT]: frame,
							[MapObjectState.DAMAGED]: frame,
						},
						fallbackColor: { intact: 0x4a3c2c, damaged: 0x4a3c2c },
						tileHeight: vertical ? length : 1,
						...(!vertical && length === 2 ? { tileWidth: 2 } : {}),
						interactSound: '/audio/sfx/footsteps/dirt.ogg',
					},
				]);
			}
		}
	}
	return Object.fromEntries(defs) as Record<StairType, InteractableDef>;
}

export const INTERACTABLE_DEFS: Record<InteractableType, InteractableDef> = {
	// ── Doors ──
	// Each door type has its own closed / open frames in `interactable/doors.json` (.claude/tools/art/world/structures/doors),
	// on the template building shell. There is only south-facing door art, so a door is only ever drawn
	// in a south-facing wall run; the map generator enforces that when placing them, and overrides the
	// frames per instance with the room's wall material (`MapInteractable.sprites`). The types differ
	// in how you get through one — a crowbar, a key, or brute force — which is the part that matters.
	[InteractableType.DOOR]: {
		type: InteractableType.DOOR,
		wallDoor: true,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.AUTO_OPEN,
		sprites: {
			[MapObjectState.INTACT]: 'doors-type-door-closed',
			[MapObjectState.DAMAGED]: 'doors-type-door-open',
		},
		fallbackColor: { intact: 0x8a6a4a, damaged: 0x5a4632 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	[InteractableType.METAL_DOOR]: {
		type: InteractableType.METAL_DOOR,
		wallDoor: true,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		requiresInventory: ItemId.CROWBAR,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to pry open',
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'doors-type-metal_door-closed',
			[MapObjectState.DAMAGED]: 'doors-type-metal_door-open',
		},
		fallbackColor: { intact: 0x6b6b6b, damaged: 0x4a4a4a },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	[InteractableType.INDUSTRIAL_DOOR]: {
		type: InteractableType.INDUSTRIAL_DOOR,
		wallDoor: true,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		requiresKey: ItemId.DOOR_KEY,
		interactAction: InteractAction.CONSUME,
		hintLabel: 'to open',
		unableToInteractText: 'I need a key',
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'doors-type-industrial_door-closed',
			[MapObjectState.DAMAGED]: 'doors-type-industrial_door-open',
		},
		fallbackColor: { intact: 0x4a4a4a, damaged: 0x333333 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	// The three keyed doors. Built from a table rather than written out three times: they differ
	// only in the key they demand and the line they refuse with, and spelling out three near-copies
	// of the industrial door is exactly how the two would drift apart.
	...keyedDoorDefs(),
	...stairDefs(),
	/**
	 * A bunker hatch — a door that lies flat. One press opens it (`durability` 1, no tool needed), which
	 * moves it to DAMAGED: `removesColliderOnDamage` is what makes an opened door a transition, so the
	 * open shaft then takes the player down when they step onto it.
	 *
	 * It never blocks, open or shut: both frames declare an empty `solid` (models/bunker-hatch/ in
	 * .claude/tools/art/world/props), so the player walks over the closed lid like ground. Highlighted
	 * in reach by the runtime outline, as the containers are; the atlas ships no highlight frames.
	 */
	[InteractableType.BUNKER_HATCH]: {
		type: InteractableType.BUNKER_HATCH,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		// PERSIST, as WOODEN_DOOR: the opened hatch has to stay drawn, and its entry alive, because
		// `getOpenedDoorsWithDestination` reads the surviving instance to find the `destination`.
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'bunker-hatch-closed',
			[MapObjectState.DAMAGED]: 'bunker-hatch-open',
		},
		fallbackColor: { intact: 0x505638, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/**
	 * The ladder up out of a bunker — the bunker room's exit, standing where a wall door would, at the
	 * north end of the slot through its wall. Walked into, like a threshold: `alwaysOpen`, so it is a
	 * transition the moment it spawns, never blocks, and claims no key press (no `interactAction`). It
	 * differs from DOORWAY only in its art — a ladder, not a floor tile — and in being reached from the
	 * tile below it, as a door is.
	 *
	 * `durability` and `minState` are the shape the def requires; with `alwaysOpen` nothing damages it.
	 */
	[InteractableType.BUNKER_LADDER]: {
		type: InteractableType.BUNKER_LADDER,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'bunker-ladder-up',
			[MapObjectState.DAMAGED]: 'bunker-ladder-up',
		},
		fallbackColor: { intact: 0x6a6e72, damaged: 0x6a6e72 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/** The storm / root cellar's wooden doors (models/cellar-hatch/): BUNKER_HATCH in wood. */
	[InteractableType.CELLAR_HATCH]: {
		type: InteractableType.CELLAR_HATCH,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'cellar-hatch-closed',
			[MapObjectState.DAMAGED]: 'cellar-hatch-open',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** The street manhole (models/manholes/): BUNKER_HATCH in cast iron, its cover levered aside. */
	[InteractableType.MANHOLE]: {
		type: InteractableType.MANHOLE,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'manhole-closed',
			[MapObjectState.DAMAGED]: 'manhole-open',
		},
		fallbackColor: { intact: 0x4c4c48, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/** The woods' old mine adit (models/mine-adit/): CELLAR_HATCH as a timber collar, its boards pried off. */
	[InteractableType.MINE_ADIT]: {
		type: InteractableType.MINE_ADIT,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-adit-boarded',
			[MapObjectState.DAMAGED]: 'mine-adit-open',
		},
		fallbackColor: { intact: 0x5a4a3a, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** Vesper Mine's timber adit (models/mine-entrances/): 2x2, the boards pried off the portal, then walked into. */
	[InteractableType.MINE_PORTAL_TIMBER]: {
		type: InteractableType.MINE_PORTAL_TIMBER,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to pry open',
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-portal-timber-boarded',
			[MapObjectState.DAMAGED]: 'mine-portal-timber-open',
		},
		fallbackColor: { intact: 0x5a4a3a, damaged: 0x16161c },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** The later concrete adit: 2x2, its rusted steel grate door forced and swung wide. */
	[InteractableType.MINE_PORTAL_CONCRETE]: {
		type: InteractableType.MINE_PORTAL_CONCRETE,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to force open',
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-portal-concrete-closed',
			[MapObjectState.DAMAGED]: 'mine-portal-concrete-open',
		},
		fallbackColor: { intact: 0x5c5a56, damaged: 0x16161c },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/** The caved portal's low crawl gap through the rubble: 2x2, walked into. */
	[InteractableType.MINE_PORTAL_CAVED]: {
		type: InteractableType.MINE_PORTAL_CAVED,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-portal-caved',
			[MapObjectState.DAMAGED]: 'mine-portal-caved',
		},
		fallbackColor: { intact: 0x4a3c2c, damaged: 0x4a3c2c },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
	},
	/** A side door (models/side-doors/): opened on approach like DOOR, drawn 1x2 (the link on the bottom cell). One frame, open or shut. */
	[InteractableType.SIDE_DOOR]: {
		type: InteractableType.SIDE_DOOR,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.AUTO_OPEN,
		sprites: {
			[MapObjectState.INTACT]: 'side-door-log-cabin-bevel-west',
			[MapObjectState.DAMAGED]: 'side-door-log-cabin-bevel-west',
		},
		fallbackColor: { intact: 0x5a4632, damaged: 0x3a2e20 },
		tileHeight: 2,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/** A cave mouth in a rock cliff's colours (models/cave-entrances/): 2x2, walked into. */
	[InteractableType.CAVE_MOUTH_ROCK]: {
		type: InteractableType.CAVE_MOUTH_ROCK,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'cave-rock-rock-ring-south',
			[MapObjectState.DAMAGED]: 'cave-rock-rock-ring-south',
		},
		fallbackColor: { intact: 0x36373c, damaged: 0x36373c },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
	},
	/** A cave mouth in a sandstone cliff's colours (models/cave-entrances/): 2x2, walked into. */
	[InteractableType.CAVE_MOUTH_SAND]: {
		type: InteractableType.CAVE_MOUTH_SAND,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'cave-sand-rock-ring-south',
			[MapObjectState.DAMAGED]: 'cave-sand-rock-ring-south',
		},
		fallbackColor: { intact: 0x74563a, damaged: 0x74563a },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
	},
	/** The open shaft collar: 2x2 and flat, its planks heaved off, then the shaft stepped into (down to the ore workings). */
	[InteractableType.MINE_SHAFT_COLLAR]: {
		type: InteractableType.MINE_SHAFT_COLLAR,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-shaft-collar-capped',
			[MapObjectState.DAMAGED]: 'mine-shaft-collar-open',
		},
		fallbackColor: { intact: 0x5a4a3a, damaged: 0x16161c },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** A padlocked plank hatch in a fieldstone kerb: CELLAR_HATCH for the mine. */
	[InteractableType.MINE_GROUND_HATCH]: {
		type: InteractableType.MINE_GROUND_HATCH,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-ground-hatch-closed',
			[MapObjectState.DAMAGED]: 'mine-ground-hatch-open',
		},
		fallbackColor: { intact: 0x5a4a3a, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	[InteractableType.MINE_CLIFF_LADDER]: {
		type: InteractableType.MINE_CLIFF_LADDER,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-cliff-ladder',
			[MapObjectState.DAMAGED]: 'mine-cliff-ladder',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x6a5a44 },
		tileHeight: 2,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** The timber mine ladder up, two cells tall in a north-wall slot (its link the slot's lower cell): LADDER_UP for the mine. */
	[InteractableType.MINE_LADDER_UP]: {
		type: InteractableType.MINE_LADDER_UP,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-ladder-up',
			[MapObjectState.DAMAGED]: 'mine-ladder-up',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x6a5a44 },
		tileHeight: 2,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** The cage's shaft gate at the bottom of the headframe's shaft, two cells tall in a north-wall slot: slid up by hand, then the cage walked into. */
	[InteractableType.MINE_CAGE_GATE]: {
		type: InteractableType.MINE_CAGE_GATE,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		bulletCanPenetrate: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-cage-gate-closed',
			[MapObjectState.DAMAGED]: 'mine-cage-gate-open',
		},
		fallbackColor: { intact: 0x5a4a3a, damaged: 0x2a2a2e },
		tileHeight: 2,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/** A grated ladder hole in the rock floor: the grate lifted off, then the ladder stepped onto. */
	[InteractableType.MINE_LADDER_HOLE]: {
		type: InteractableType.MINE_LADDER_HOLE,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-ladder-hole-grated',
			[MapObjectState.DAMAGED]: 'mine-ladder-hole',
		},
		fallbackColor: { intact: 0x44341e, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/** An iron-strapped winze hatch: heaved over, then the ladder down stepped onto (L1's goes straight down to the flooded deep). */
	[InteractableType.MINE_WINZE_HATCH]: {
		type: InteractableType.MINE_WINZE_HATCH,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-winze-hatch-closed',
			[MapObjectState.DAMAGED]: 'mine-winze-hatch-open',
		},
		fallbackColor: { intact: 0x5a4a3a, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** A sheer ore chute in the floor: stepping in drops the player to the level below, like FLOOR_HOLE. */
	[InteractableType.MINE_ORE_PASS]: {
		type: InteractableType.MINE_ORE_PASS,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-ore-pass',
			[MapObjectState.DAMAGED]: 'mine-ore-pass',
		},
		fallbackColor: { intact: 0x16161c, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** A rope tied off at a hole's lip, down into the Motherlode: walked onto, like FLOOR_HOLE. */
	[InteractableType.MINE_ROPE_DESCENT]: {
		type: InteractableType.MINE_ROPE_DESCENT,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'mine-rope-descent',
			[MapObjectState.DAMAGED]: 'mine-rope-descent',
		},
		fallbackColor: { intact: 0x16161c, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** The wooden ladder up out of a cellar: BUNKER_LADDER in wood. */
	[InteractableType.CELLAR_LADDER]: {
		type: InteractableType.CELLAR_LADDER,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'cellar-ladder-up',
			[MapObjectState.DAMAGED]: 'cellar-ladder-up',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x6a5a44 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** The interior floor trapdoor (models/vertical-links/): CELLAR_HATCH set flush in the floorboards. */
	[InteractableType.TRAPDOOR]: {
		type: InteractableType.TRAPDOOR,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		highlight: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'trapdoor-closed',
			[MapObjectState.DAMAGED]: 'trapdoor-open',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	[InteractableType.FLOOR_HOLE]: {
		type: InteractableType.FLOOR_HOLE,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'floor-hole',
			[MapObjectState.DAMAGED]: 'floor-hole',
		},
		fallbackColor: { intact: 0x16161c, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	[InteractableType.STAIRS_DOWN]: {
		type: InteractableType.STAIRS_DOWN,
		triggerInset: 0.25,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'stairs-down',
			[MapObjectState.DAMAGED]: 'stairs-down',
		},
		fallbackColor: { intact: 0x4a3c2c, damaged: 0x4a3c2c },
		tileHeight: 2,
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
	},
	[InteractableType.STAIRS_UP]: {
		type: InteractableType.STAIRS_UP,
		triggerInset: 0.25,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'stairs-up',
			[MapObjectState.DAMAGED]: 'stairs-up',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x6a5a44 },
		tileHeight: 1,
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
	},
	[InteractableType.LADDER_UP]: {
		type: InteractableType.LADDER_UP,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		sprites: {
			[MapObjectState.INTACT]: 'ladder-up',
			[MapObjectState.DAMAGED]: 'ladder-up',
		},
		fallbackColor: { intact: 0x6a5a44, damaged: 0x6a5a44 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	[InteractableType.LADDER_HOLE]: {
		type: InteractableType.LADDER_HOLE,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'ladder-hole',
			[MapObjectState.DAMAGED]: 'ladder-hole',
		},
		fallbackColor: { intact: 0x16161c, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** A dug hole in woods/grass with a rough ladder going down (models/ladder-holes/): LADDER_HOLE in dirt. */
	[InteractableType.LADDER_HOLE_DIRT]: {
		type: InteractableType.LADDER_HOLE_DIRT,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'ladder-hole-dirt',
			[MapObjectState.DAMAGED]: 'ladder-hole-dirt',
		},
		fallbackColor: { intact: 0x44341e, damaged: 0x44341e },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
	},
	/** An open utility shaft in a concrete pad (models/ladder-holes/): LADDER_HOLE in steel. */
	[InteractableType.LADDER_HOLE_GRATE]: {
		type: InteractableType.LADDER_HOLE_GRATE,
		durability: 1,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		alwaysOpen: true,
		flat: true,
		sprites: {
			[MapObjectState.INTACT]: 'ladder-hole-grate',
			[MapObjectState.DAMAGED]: 'ladder-hole-grate',
		},
		fallbackColor: { intact: 0x505050, damaged: 0x505050 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/**
	 * The surface vent-shaft housing (models/vent-links/): MANHOLE as a standing vent stack. Not `flat`, and
	 * its shut frame collides on its foot until the stack is pried off, leaving the open shaft to step into.
	 */
	[InteractableType.VENT_SHAFT]: {
		type: InteractableType.VENT_SHAFT,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to pry open',
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'vent-shaft-closed',
			[MapObjectState.DAMAGED]: 'vent-shaft-open',
		},
		fallbackColor: { intact: 0x666a68, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
	/**
	 * A wall vent (models/vent-links/) in a north-wall slot, as a level link (`wall-vent`) both ways: the
	 * cover blocks the slot like a shut door until pried off, then the duct mouth is walked into.
	 */
	[InteractableType.WALL_VENT]: {
		type: InteractableType.WALL_VENT,
		durability: 1,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to pry open',
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'wall-vent-closed',
			[MapObjectState.DAMAGED]: 'wall-vent-open',
		},
		fallbackColor: { intact: 0x666a68, damaged: 0x16161c },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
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
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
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
		interactSound: '/audio/sfx/footsteps/dirt.ogg',
	},
	[InteractableType.WOODEN_DOOR]: {
		type: InteractableType.WOODEN_DOOR,
		wallDoor: true,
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
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'doors-type-wooden_door-closed',
			[MapObjectState.DAMAGED]: 'doors-type-wooden_door-open',
		},
		fallbackColor: { intact: 0xa0522d, damaged: 0x654321 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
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
			open: '/audio/sfx/world/container-open.ogg',
			close: '/audio/sfx/world/container-close.ogg',
		},
		lootTable: [
			{
				itemId: ItemId.AMMO_9MM,
				chance: 0.6,
				minQuantity: 10,
				maxQuantity: 30,
			},
			{
				itemId: ItemId.AMMO_12G,
				chance: 0.35,
				minQuantity: 4,
				maxQuantity: 12,
			},
			{ itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 3 },
			{ itemId: ItemId.GLOCK, chance: 0.12, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.SCRAP_METAL,
				chance: 0.4,
				minQuantity: 1,
				maxQuantity: 3,
			},
			{
				itemId: ItemId.ANTIDOTE_VIAL,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.LAB_BADGE, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.LOGIC_BOARD,
				chance: 0.25,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.SYRINGE,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.DANGEROUS,
			},
			{
				itemId: ItemId.MEDICATION,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.FLASHLIGHT,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.M1911, chance: 0.06, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.RUGER_10_22,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.FLARE_GUN,
				chance: 0.03,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.DEAGLE, chance: 0.01, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.MAGNUM, chance: 0.01, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.RADAR, chance: 0.015, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.VAULT_KEY_CARD,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
			},
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'metal-box-closed-south',
			[MapObjectState.DAMAGED]: 'metal-box-open-south',
		},
		fallbackColor: { intact: 0x556b2f, damaged: 0x3b4a23 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/container-open.ogg',
	},
	[InteractableType.WOODEN_BARREL]: {
		type: InteractableType.WOODEN_BARREL,
		durability: 50,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to smash',
		lootTable: [
			{ itemId: ItemId.BREAD, chance: 0.55, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.POTATO, chance: 0.45, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.RICE, chance: 0.2, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.AMMO_9MM, chance: 0.4, minQuantity: 5, maxQuantity: 10 },
			{
				itemId: ItemId.AMMO_22LR,
				chance: 0.4,
				minQuantity: 10,
				maxQuantity: 20,
			},
			{ itemId: ItemId.CROWBAR, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.WHISKEY, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.FUEL_CAN, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.MOLOTOV, chance: 0.08, minQuantity: 1, maxQuantity: 1 },
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'wooden-barrel-closed-south',
			[MapObjectState.DAMAGED]: 'wooden-barrel-open-south',
		},
		fallbackColor: { intact: 0x8b6914, damaged: 0x5c4a0e },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/barrel-break.ogg',
		smashEffect: VfxEffect.SMASH_WOOD,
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
			{
				itemId: ItemId.AMMO_44MAG,
				chance: 0.3,
				minQuantity: 3,
				maxQuantity: 8,
			},
			{ itemId: ItemId.FUEL_CAN, chance: 0.25, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.PROPANE_TANK,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.MOLOTOV, chance: 0.1, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.FIRE_EXTINGUISHER,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.FLAMETHROWER,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
			},
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'metal-barrel-closed-south',
			[MapObjectState.DAMAGED]: 'metal-barrel-open-south',
		},
		fallbackColor: { intact: 0x5a5a5a, damaged: 0x3d3d3d },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/container-open.ogg',
		smashEffect: VfxEffect.SMASH_METAL,
	},
	[InteractableType.WOODEN_CRATE]: {
		type: InteractableType.WOODEN_CRATE,
		durability: 50,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to smash',
		lootTable: [
			{ itemId: ItemId.BREAD, chance: 0.45, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.TUNA_CAN, chance: 0.25, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.POTATO, chance: 0.35, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.EXPLODING_POTATO,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
			{
				itemId: ItemId.AMMO_22LR,
				chance: 0.35,
				minQuantity: 8,
				maxQuantity: 16,
			},
			{ itemId: ItemId.CROWBAR, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.KNIFE, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.BASEBALL_BAT,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.ROPE, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.WOODEN_PLANKS,
				chance: 0.2,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{ itemId: ItemId.NAILS, chance: 0.2, minQuantity: 1, maxQuantity: 4 },
			{ itemId: ItemId.BARBWIRE, chance: 0.1, minQuantity: 1, maxQuantity: 3 },
			{ itemId: ItemId.FLARE, chance: 0.1, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.COMPASS, chance: 0.02, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.JOURNAL, chance: 0.03, minQuantity: 1, maxQuantity: 1 },
		],
		bulletCanPenetrate: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'wooden-crate-closed-south',
			[MapObjectState.DAMAGED]: 'wooden-crate-open-south',
		},
		fallbackColor: { intact: 0x9b7b3a, damaged: 0x6b5528 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
		smashEffect: VfxEffect.SMASH_WOOD,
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
			{
				itemId: ItemId.AMMO_9MM,
				chance: 0.6,
				minQuantity: 10,
				maxQuantity: 25,
			},
			{ itemId: ItemId.AMMO_12G, chance: 0.5, minQuantity: 4, maxQuantity: 10 },
			{ itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 3 },
			{
				itemId: ItemId.AMMO_44MAG,
				chance: 0.4,
				minQuantity: 5,
				maxQuantity: 12,
			},
			{ itemId: ItemId.SHOTGUN, chance: 0.08, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.SCRAP_METAL,
				chance: 0.4,
				minQuantity: 1,
				maxQuantity: 3,
			},
			{
				itemId: ItemId.SALVAGED_CIRCUIT_BOARD,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.POWER_PACK,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.GRENADE, chance: 0.1, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.AXE, chance: 0.08, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.SPIKED_BAT,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.LEATHER_JACKET,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.BOOTS, chance: 0.08, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.REVOLVER, chance: 0.06, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.MOTORCYCLE_HELMET,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.BODY_ARMOR,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.DYNAMITE, chance: 0.05, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.EXPLODING_POTATO,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.POTATO_LAUNCHER,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.AK47, chance: 0.04, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.MED_KIT,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.HOSTILE,
			},
			{
				itemId: ItemId.MORPHINE,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.HOSTILE,
			},
			{ itemId: ItemId.C4, chance: 0.02, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.ROCKET_LAUNCHER,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.GHILLIE_SUIT,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.ASSAULT_PACK,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.HOSTILE,
			},
			{
				itemId: ItemId.POWER_PLANT_KEY_CARD,
				chance: 0.03,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.LAB_KEY_CARD,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.BIOLAB_KEY_CARD,
				chance: 0.015,
				minQuantity: 1,
				maxQuantity: 1,
			},
		],
		bulletCanPenetrate: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'metal-crate-closed-south',
			[MapObjectState.DAMAGED]: 'metal-crate-open-south',
		},
		fallbackColor: { intact: 0x4a5a4a, damaged: 0x333d33 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/container-open.ogg',
		smashEffect: VfxEffect.SMASH_METAL,
	},
	[InteractableType.AMMO_CRATE_STACK]: {
		type: InteractableType.AMMO_CRATE_STACK,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		requiresInventory: ItemId.CROWBAR,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to pry open',
		chestSlots: CHEST_SLOTS,
		chestOpenHintLabel: 'to search',
		chestSounds: {
			open: '/audio/sfx/world/container-open.ogg',
			close: '/audio/sfx/world/container-close.ogg',
		},
		lootTable: [
			{
				itemId: ItemId.AMMO_556,
				chance: 0.6,
				minQuantity: 15,
				maxQuantity: 40,
			},
			{
				itemId: ItemId.AMMO_9MM,
				chance: 0.5,
				minQuantity: 10,
				maxQuantity: 30,
			},
			{ itemId: ItemId.AMMO_12G, chance: 0.4, minQuantity: 4, maxQuantity: 12 },
			{ itemId: ItemId.GRENADE, chance: 0.2, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.M4A4, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.MILITARY_MRE,
				chance: 0.3,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.POWER_PLANT_BADGE,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.GENERATOR_CONTROL_MODULE,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.SMOKE_GRENADE,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{ itemId: ItemId.TEAR_GAS, chance: 0.08, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.POISON_GRENADE,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.AMMO_ROCKET,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.FLASH_BANG,
				chance: 0.04,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.KEVLAR_HELMET,
				chance: 0.04,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.NIGHT_VISION_GOGGLES,
				chance: 0.04,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.M249, chance: 0.03, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.GRENADE_LAUNCHER,
				chance: 0.03,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.C4, chance: 0.02, minQuantity: 1, maxQuantity: 2 },
		],
		bulletCanPenetrate: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'ammo-crate-stack-variation-1-closed-south',
			[MapObjectState.DAMAGED]: 'ammo-crate-stack-variation-1-open-south',
		},
		fallbackColor: { intact: 0x4a5a3a, damaged: 0x333d28 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/container-open.ogg',
	},
	[InteractableType.SUPPLY_CRATE_STACK]: {
		type: InteractableType.SUPPLY_CRATE_STACK,
		durability: 50,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to smash',
		lootTable: [
			{ itemId: ItemId.SPAM_CAN, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.WATER_BOTTLE,
				chance: 0.5,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{ itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 3 },
			{
				itemId: ItemId.MED_KIT,
				chance: 0.2,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.HOSTILE,
			},
			{ itemId: ItemId.BATTERIES, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.MILITARY_MRE,
				chance: 0.35,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.WAREHOUSE_BADGE,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.WOODEN_PLANKS,
				chance: 0.25,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.MEDICATION,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.SYRINGE,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.DANGEROUS,
			},
			{
				itemId: ItemId.MORPHINE,
				chance: 0.12,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.HOSTILE,
			},
			{
				itemId: ItemId.HOSPITAL_BADGE,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.SLEEPING_BAG,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.SLEEPING_BAG_TAN,
				chance: 0.06,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.BINOCULARS,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.WALKIE_TALKIE,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.GAS_MASK, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.HIKING_BACKPACK,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.MODERATE,
			},
			{
				itemId: ItemId.TACTICAL_CROCS,
				chance: 0.02,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.WAREHOUSE_KEY_CARD,
				chance: 0.04,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.HOSPITAL_KEY_CARD,
				chance: 0.03,
				minQuantity: 1,
				maxQuantity: 1,
			},
		],
		bulletCanPenetrate: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'supply-crate-stack-variation-1-closed-south',
			[MapObjectState.DAMAGED]: 'supply-crate-stack-variation-1-open-south',
		},
		fallbackColor: { intact: 0x7a6a3a, damaged: 0x54492a },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
		smashEffect: VfxEffect.SMASH_WOOD,
	},
	[InteractableType.TOOLBOX]: {
		type: InteractableType.TOOLBOX,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		chestSlots: CHEST_SLOTS,
		chestOpenHintLabel: 'to search',
		chestSounds: {
			open: '/audio/sfx/world/toolbox-open.ogg',
			close: '/audio/sfx/world/toolbox-close.ogg',
		},
		lootTable: [
			{ itemId: ItemId.DUCT_TAPE, chance: 0.6, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.SCRAP_METAL,
				chance: 0.5,
				minQuantity: 1,
				maxQuantity: 3,
			},
			{
				itemId: ItemId.WIRE_CUTTERS,
				chance: 0.2,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.PIPE_WRENCH,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.BATTERIES, chance: 0.4, minQuantity: 1, maxQuantity: 3 },
			{
				itemId: ItemId.FLASHLIGHT,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.ROPE, chance: 0.3, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.NAILS, chance: 0.5, minQuantity: 1, maxQuantity: 5 },
			{
				itemId: ItemId.WOODEN_PLANKS,
				chance: 0.3,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{
				itemId: ItemId.CIRCUIT_BOARD,
				chance: 0.25,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.MOTOR_CONTROL_MODULE,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.CROWBAR, chance: 0.25, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.LIGHTER, chance: 0.15, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.BRASS_KNUCKLES,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.HARD_HAT, chance: 0.08, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.HATCHET, chance: 0.06, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.SHOVEL, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.HEADLAMP, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'toolbox-closed-south',
			[MapObjectState.DAMAGED]: 'toolbox-open-south',
		},
		fallbackColor: { intact: 0x7a3a2a, damaged: 0x54281d },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/toolbox-open.ogg',
	},
	[InteractableType.FIRST_AID_KIT]: {
		type: InteractableType.FIRST_AID_KIT,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		chestSlots: CHEST_SLOTS,
		chestOpenHintLabel: 'to search',
		chestSounds: {
			open: '/audio/sfx/world/container-open.ogg',
			close: '/audio/sfx/world/container-close.ogg',
		},
		lootTable: [
			{ itemId: ItemId.BANDAGE, chance: 0.7, minQuantity: 1, maxQuantity: 3 },
			{
				itemId: ItemId.SYRINGE,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.DANGEROUS,
			},
			{
				itemId: ItemId.MED_KIT,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.DANGEROUS,
			},
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'first-aid-kit-closed-south',
			[MapObjectState.DAMAGED]: 'first-aid-kit-open-south',
		},
		fallbackColor: { intact: 0x9a9484, damaged: 0x5c5850 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/container-open.ogg',
	},
	[InteractableType.CARDBOARD_BOX_PILE]: {
		type: InteractableType.CARDBOARD_BOX_PILE,
		durability: 25,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to smash',
		lootTable: [
			{ itemId: ItemId.BEANS, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.COLA_BOTTLE,
				chance: 0.3,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.MATCHES, chance: 0.3, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.DUCT_TAPE, chance: 0.2, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.CHOCOLATE,
				chance: 0.25,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.BONE, chance: 0.15, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.LIGHTER, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.NICOTINE_POUCH,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{ itemId: ItemId.BEANIE, chance: 0.06, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.SKI_MASK, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.BICYCLE_HELMET,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.SCHOOL_BAG,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.FRYING_PAN,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.WHITE_MONSTER,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.WINGBULL_DRINK,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.VINYL_RECORD,
				chance: 0.03,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.JOURNAL, chance: 0.03, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.DOOR_KEY, chance: 0.02, minQuantity: 1, maxQuantity: 1 },
		],
		bulletCanPenetrate: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'cardboard-box-pile-closed-south',
			[MapObjectState.DAMAGED]: 'cardboard-box-pile-open-south',
		},
		fallbackColor: { intact: 0x8a7350, damaged: 0x5e4e37 },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/cardboard-break.ogg',
		smashEffect: VfxEffect.SMASH_CARDBOARD,
	},
	[InteractableType.WOODEN_CHEST]: {
		type: InteractableType.WOODEN_CHEST,
		durability: 50,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to smash',
		lootTable: [
			{ itemId: ItemId.BREAD, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
			{ itemId: ItemId.MATCHES, chance: 0.3, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.AMMO_9MM, chance: 0.3, minQuantity: 3, maxQuantity: 8 },
			{
				itemId: ItemId.AMMO_22LR,
				chance: 0.35,
				minQuantity: 8,
				maxQuantity: 16,
			},
			{ itemId: ItemId.WHISKEY, chance: 0.2, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.VINYL_RECORD,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.COMPASS, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
			{
				itemId: ItemId.MED_KIT,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.DANGEROUS,
			},
			{ itemId: ItemId.REVOLVER, chance: 0.05, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.DOOR_KEY, chance: 0.1, minQuantity: 1, maxQuantity: 1 },
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'wooden-chest-closed-south',
			[MapObjectState.DAMAGED]: 'wooden-chest-open-south',
		},
		fallbackColor: { intact: 0x46342a, damaged: 0x30241d },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wood-break.ogg',
		smashEffect: VfxEffect.SMASH_WOOD,
	},
	[InteractableType.WOODEN_TALL_CABINET]: {
		type: InteractableType.WOODEN_TALL_CABINET,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to open',
		chestSlots: CHEST_SLOTS,
		chestOpenHintLabel: 'to search',
		chestSounds: {
			open: '/audio/sfx/world/container-open.ogg',
			close: '/audio/sfx/world/container-close.ogg',
		},
		lootTable: [
			{ itemId: ItemId.BEANS, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.WATER_BOTTLE,
				chance: 0.4,
				minQuantity: 1,
				maxQuantity: 2,
			},
			{ itemId: ItemId.MATCHES, chance: 0.35, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.BANDAGE, chance: 0.4, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.DUCT_TAPE,
				chance: 0.25,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.BATTERIES, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.VINYL_RECORD,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.BINOCULARS,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.HOSPITAL_BADGE,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.SALVAGED_CIRCUIT_BOARD,
				chance: 0.2,
				minQuantity: 1,
				maxQuantity: 1,
			},
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'wooden-tall-cabinet-closed-south',
			[MapObjectState.DAMAGED]: 'wooden-tall-cabinet-open-south',
		},
		fallbackColor: { intact: 0x5c4330, damaged: 0x3e2d20 },
		tileHeight: 2,
		interactSound: '/audio/sfx/world/container-open.ogg',
	},
	[InteractableType.METAL_TALL_CABINET]: {
		type: InteractableType.METAL_TALL_CABINET,
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		requiresInventory: ItemId.CROWBAR,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to pry open',
		chestSlots: CHEST_SLOTS,
		chestOpenHintLabel: 'to search',
		chestSounds: {
			open: '/audio/sfx/world/container-open.ogg',
			close: '/audio/sfx/world/container-close.ogg',
		},
		lootTable: [
			{ itemId: ItemId.AMMO_9MM, chance: 0.5, minQuantity: 8, maxQuantity: 20 },
			{ itemId: ItemId.BANDAGE, chance: 0.6, minQuantity: 1, maxQuantity: 3 },
			{
				itemId: ItemId.MED_KIT,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
				minDifficulty: Difficulty.HOSTILE,
			},
			{ itemId: ItemId.BATTERIES, chance: 0.4, minQuantity: 1, maxQuantity: 3 },
			{
				itemId: ItemId.POWER_PACK,
				chance: 0.08,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.FLASHLIGHT,
				chance: 0.15,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{ itemId: ItemId.LAMP, chance: 0.08, minQuantity: 1, maxQuantity: 1 },
			{ itemId: ItemId.DUCT_TAPE, chance: 0.3, minQuantity: 1, maxQuantity: 2 },
			{
				itemId: ItemId.HOSPITAL_KEY_CARD,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.POWER_PLANT_KEY_CARD,
				chance: 0.05,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.BIOLAB_KEY_CARD,
				chance: 0.03,
				minQuantity: 1,
				maxQuantity: 1,
			},
			{
				itemId: ItemId.BINOCULARS,
				chance: 0.1,
				minQuantity: 1,
				maxQuantity: 1,
			},
		],
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'metal-tall-cabinet-closed-south',
			[MapObjectState.DAMAGED]: 'metal-tall-cabinet-open-south',
		},
		fallbackColor: { intact: 0x4c5559, damaged: 0x353c3f },
		tileHeight: 2,
		interactSound: '/audio/sfx/world/container-open.ogg',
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
		bulletCanPenetrate: true,
		// TODO-HUMAN-ADD-ART: no gate art exists, so both states borrow the plain fence
		// run. The gate reads as a section of fence until then, which is why the generator no
		// longer places one — a fence enclosure gets an open gap instead (see
		// `placeFenceEnclosure`). This definition is kept for when the art and the open/close
		// behaviour land; nothing on a map references it today.
		sprites: {
			[MapObjectState.INTACT]: 'chain-link-fence-b',
			[MapObjectState.DAMAGED]: 'chain-link-fence-b',
		},
		fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wire-cut.ogg',
		smashEffect: VfxEffect.SMASH_METAL,
	},
	[InteractableType.METAL_FENCE_TL]: makeFenceDef(
		InteractableType.METAL_FENCE_TL,
		'tl',
	),
	[InteractableType.METAL_FENCE_T]: makeFenceDef(
		InteractableType.METAL_FENCE_T,
		't',
	),
	[InteractableType.METAL_FENCE_TR]: makeFenceDef(
		InteractableType.METAL_FENCE_TR,
		'tr',
	),
	[InteractableType.METAL_FENCE_L]: makeFenceDef(
		InteractableType.METAL_FENCE_L,
		'l',
	),
	[InteractableType.METAL_FENCE_C]: makeFenceDef(
		InteractableType.METAL_FENCE_C,
		'c',
	),
	[InteractableType.METAL_FENCE_R]: makeFenceDef(
		InteractableType.METAL_FENCE_R,
		'r',
	),
	[InteractableType.METAL_FENCE_BL]: makeFenceDef(
		InteractableType.METAL_FENCE_BL,
		'bl',
	),
	[InteractableType.METAL_FENCE_B]: makeFenceDef(
		InteractableType.METAL_FENCE_B,
		'b',
	),
	[InteractableType.METAL_FENCE_BR]: makeFenceDef(
		InteractableType.METAL_FENCE_BR,
		'br',
	),
	[InteractableType.WOODEN_SIGN]: {
		type: InteractableType.WOODEN_SIGN,
		durability: 9999,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		interactAction: InteractAction.DIALOG,
		hintLabel: 'to read',
		narrowInteract: true,
		highlight: true,
		sprites: {
			[MapObjectState.INTACT]: 'sign-wooden',
			[MapObjectState.DAMAGED]: 'sign-wooden',
		},
		fallbackColor: { intact: 0x8b6914, damaged: 0x8b6914 },
		tileHeight: 1,
		// Reading, not opening: the page flip, not a door creak.
		interactSound: '/audio/ui/page.ogg',
	},
	// `durability` 9999 so an explosion never knocks it into DAMAGED: that frame is the repaired one.
	[InteractableType.GENERATOR]: {
		type: InteractableType.GENERATOR,
		durability: 9999,
		minState: MapObjectState.INTACT,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		sprites: {
			[MapObjectState.INTACT]: 'generator-broken',
			[MapObjectState.DAMAGED]: 'generator-running',
		},
		fallbackColor: { intact: 0x6b5a2e, damaged: 0x7a6a34 },
		tileHeight: 2,
		tileWidth: 2,
		interactSound: '/audio/sfx/world/door-metal.ogg',
	},
};

/**
 * Builds a fence-segment definition. Every segment behaves identically — cut with
 * wire cutters while facing it, then removed entirely — and differs only in which
 * sprite variant it draws, so `variant` is just the atlas frame suffix (`tl`, `t`, `c`, …).
 * Where each one blocks is `solid` on that frame in `chain-link-fence.json`, which is why all
 * nine share one definition body.
 *
 * DAMAGED reuses the intact frame: the fence art has no cut variant yet, and the
 * cut is already legible from the collider dropping out. Give it its own frame when
 * damaged art lands.
 */
function makeFenceDef(
	type: InteractableType,
	variant: string,
): InteractableDef {
	return {
		type,
		durability: 25,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.REMOVE,
		requiresInventory: ItemId.WIRE_CUTTERS,
		interactAction: InteractAction.ATTACK,
		hintLabel: 'to cut',
		narrowInteract: true,
		bulletCanPenetrate: true,
		sprites: {
			[MapObjectState.INTACT]: `chain-link-fence-${variant}`,
			[MapObjectState.DAMAGED]: `chain-link-fence-${variant}`,
		},
		fallbackColor: { intact: 0x7a7a7a, damaged: 0x5a5a5a },
		tileHeight: 1,
		interactSound: '/audio/sfx/world/wire-cut.ogg',
		smashEffect: VfxEffect.SMASH_METAL,
	};
}
