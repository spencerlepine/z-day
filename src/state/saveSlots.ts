/**
 * Save slot operations — the only place the active slot changes. See saveSlotStorage.ts for
 * how the stores are partitioned; this module just moves both of them between partitions.
 *
 * Call these from menus only (title / save-data screen), never mid-gameplay: a store write
 * landing during the async rehydrate would go to the new slot.
 */
import { resetCamouflage } from '../systems/actors/PlayerCamouflage';
import { hydratePlayerBuffs } from '../systems/actors/PlayerBuffs';
import { gameStore } from './gameStore';
import { globalStore } from './globalStore';
import {
	backingSaveStorage,
	DEFAULT_SAVE_SLOT_ID,
	getActiveSaveSlotId,
	newSaveSlotId,
	SAVE_SLOT_COUNT,
	setActiveSaveSlotId,
	slotStorageKey,
} from './saveSlotStorage';

/** Every slot-partitioned store, so a new one is added in exactly one place. */
const SLOT_STORES = [gameStore, globalStore] as const;

/** Where the registry lives: unpartitioned, since it is what names the partitions. */
const SLOT_REGISTRY_KEY = 'rpg-save-slots';

/** The menu's slots, by position: each holds a slot id (a UUID) once claimed, else null. */
async function readSlotRegistry(): Promise<(string | null)[]> {
	const registry: (string | null)[] = Array(SAVE_SLOT_COUNT).fill(null);
	const raw = await backingSaveStorage.getItem(SLOT_REGISTRY_KEY);
	if (typeof raw !== 'string') return registry;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (Array.isArray(parsed)) {
			for (let i = 0; i < SAVE_SLOT_COUNT; i++)
				registry[i] = typeof parsed[i] === 'string' ? parsed[i] : null;
		}
	} catch {
		// An unreadable registry reads as all-empty.
	}
	return registry;
}

async function writeSlotRegistry(registry: (string | null)[]): Promise<void> {
	await backingSaveStorage.setItem(SLOT_REGISTRY_KEY, JSON.stringify(registry));
}

/** One menu position. `id` is null until claimed; `createdAt` is null unless it holds a played save. */
export interface SaveSlotInfo {
	id: string | null;
	createdAt: number | null;
}

/** Every menu position in order, with whether each holds a save. */
export async function listSaveSlots(): Promise<SaveSlotInfo[]> {
	const registry = await readSlotRegistry();
	return Promise.all(
		registry.map(async (id) => ({
			id,
			createdAt: id ? await getSaveSlotCreatedAt(id) : null,
		})),
	);
}

/**
 * The slot id at `position`, minting and registering a new UUID if the position has none. A
 * claimed-but-never-played id is reused, so abandoning a new mission leaves nothing behind.
 */
export async function claimSaveSlot(position: number): Promise<string> {
	const registry = await readSlotRegistry();
	const existing = registry[position];
	if (existing) return existing;
	const id = newSaveSlotId();
	registry[position] = id;
	await writeSlotRegistry(registry);
	return id;
}

/**
 * When `slotId`'s save was created, or null when the slot holds no played save. Reads the player
 * store's key — a slot is written to both or neither. Judged by `lastSaveTimestamp` rather than the
 * key existing: deleting the active slot resets the live game, and that reset persists a fresh
 * (timestamp-less) state back into the slot. A save older than `createdTimestamp` reports its last
 * save instead.
 */
export async function getSaveSlotCreatedAt(
	slotId: string,
): Promise<number | null> {
	const key = slotStorageKey(gameStore.persist.getOptions().name!, slotId);
	const raw = await backingSaveStorage.getItem(key);
	if (typeof raw !== 'string') return null;
	try {
		const state = JSON.parse(raw)?.state;
		return state?.lastSaveTimestamp
			? (state.createdTimestamp ?? state.lastSaveTimestamp)
			: null;
	} catch {
		return null;
	}
}

/** `MM/DD/YY` in local time. */
export function formatSaveDate(timestamp: number): string {
	const d = new Date(timestamp);
	return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
}

/** `MSN #<first four chars of the slot id> (MM/DD/YY)`. */
export function formatSaveLabel(slotId: string, createdAt: number): string {
	return `MSN #${slotId.slice(0, 4)} (${formatSaveDate(createdAt)})`;
}

export async function isSaveSlotFilled(slotId: string): Promise<boolean> {
	return (await getSaveSlotCreatedAt(slotId)) !== null;
}

/**
 * Makes `slotId` the active slot and loads both stores from it. An empty slot loads as a fresh
 * game (see `saveSlotPersistOptions`' merge); nothing is written until the game next changes.
 */
export async function switchSaveSlot(slotId: string): Promise<void> {
	if (slotId === getActiveSaveSlotId()) return;
	// Mobile controls are chosen on the title screen, before any slot is active, so the choice has to
	// follow the player into the slot they pick rather than be replaced by that slot's stored value.
	const mobileControls = gameStore.getState().mobileControls;
	setActiveSaveSlotId(slotId);
	await Promise.all(SLOT_STORES.map((store) => store.persist.rehydrate()));
	if (mobileControls) gameStore.getState().setMobileControls(true);
	// Runtime singletons that mirror the save, re-seeded the same way an import does.
	hydratePlayerBuffs();
	resetCamouflage();
}

/**
 * Erases a slot from storage and frees its position. Deleting the active slot also resets the live
 * game to fresh — parked on the boot placeholder first, so the reset's own persist can't write the
 * deleted slot's keys back.
 */
export async function deleteSaveSlot(slotId: string): Promise<void> {
	if (slotId === getActiveSaveSlotId()) {
		setActiveSaveSlotId(DEFAULT_SAVE_SLOT_ID);
		gameStore.getState().clearSave();
		resetCamouflage();
	}
	await Promise.all(
		SLOT_STORES.map((store) =>
			backingSaveStorage.removeItem(
				slotStorageKey(store.persist.getOptions().name!, slotId),
			),
		),
	);
	const registry = await readSlotRegistry();
	await writeSlotRegistry(registry.map((id) => (id === slotId ? null : id)));
}
