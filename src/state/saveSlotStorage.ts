/**
 * Save slots — the one partition key every persisted store reads and writes under.
 *
 * Both `gameStore` and `globalStore` take their persist options from `saveSlotPersistOptions`,
 * whose storage resolves the active slot id **at call time**. So no store, system or UI ever
 * passes a slot id around: whatever slot is active is what every read and write lands in.
 * Changing slots is `switchSaveSlot` (saveSlots.ts), never a bare `setActiveSaveSlotId`.
 *
 * IndexedDB keys are `<storeName>:<slotId>`, e.g. `rpg-game-state:3485-3f2b…` (four random digits, then a UUID v4).
 * Which UUID sits in which of the menu's positions is the slot registry (saveSlots.ts).
 *
 * A leaf on purpose (no store imports), since both stores import it.
 */
import { createJSONStorage, type StateStorage } from 'zustand/middleware';
import { scriptDriven } from '../RunMode';
import { indexedDBStorage, memoryStorage } from './indexedDBStorage';

/** How many slots the Save Slots and Choose Slot screens list. */
export const SAVE_SLOT_COUNT = 3;

/**
 * The slot active on boot, before the player picks one. Not a real slot: it is never in the
 * registry, so it never lists as a save.
 */
export const DEFAULT_SAVE_SLOT_ID = 'no-slot';

/** The fixed slot the Choose Slot screen's Demo World button uses; wiped on every entry. */
export const PLAY_TESTING_SAVE_SLOT_ID = 'play-testing';

/** A fresh, globally unique slot id: four random digits (shown in the menu label), a dash, then a UUID v4. */
export function newSaveSlotId(): string {
	const digits = String(
		crypto.getRandomValues(new Uint16Array(1))[0] % 10000,
	).padStart(4, '0');
	return `${digits}-${newUuid()}`;
}

function newUuid(): string {
	if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	// `randomUUID` is limited to secure contexts; a plain-http LAN dev server lacks it.
	const b = crypto.getRandomValues(new Uint8Array(16));
	b[6] = (b[6] & 0x0f) | 0x40;
	b[8] = (b[8] & 0x3f) | 0x80;
	const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

let activeSaveSlotId = DEFAULT_SAVE_SLOT_ID;

export function getActiveSaveSlotId(): string {
	return activeSaveSlotId;
}

/** Whether the dev testing world (Demo World) is the active slot. Never true in a script-driven run. */
export const isPlayTesting = (): boolean =>
	activeSaveSlotId === PLAY_TESTING_SAVE_SLOT_ID;

/** Only `switchSaveSlot` calls this — it also rehydrates the stores from the new slot. */
export function setActiveSaveSlotId(slotId: string): void {
	activeSaveSlotId = slotId;
}

/** The storage key a store persists under for `slotId` (default: the active slot). */
export function slotStorageKey(
	storeName: string,
	slotId: string = activeSaveSlotId,
): string {
	return `${storeName}:${slotId}`;
}

/** Wraps a storage adapter so every key is partitioned by the active slot. */
function slotScopedStorage(inner: StateStorage): StateStorage {
	return {
		getItem: (name) => inner.getItem(slotStorageKey(name)),
		setItem: (name, value) => inner.setItem(slotStorageKey(name), value),
		removeItem: (name) => inner.removeItem(slotStorageKey(name)),
	};
}

/** The raw backing storage — the player's IndexedDB, or memory in a script-driven run (RunMode.ts). */
export const backingSaveStorage: StateStorage = scriptDriven
	? memoryStorage()
	: indexedDBStorage;

/**
 * The persist options shared by every slot-partitioned store.
 *
 * `merge` lays the stored state over **fresh defaults** rather than over the live state. On the
 * first load that is the same thing; on a slot switch it is what stops an empty slot inheriting
 * the previous slot's state (persist leaves the live state untouched when storage has nothing).
 */
export function saveSlotPersistOptions<S>(
	name: string,
	freshDefaults: () => Partial<S>,
) {
	return {
		name,
		storage: createJSONStorage<S>(() => slotScopedStorage(backingSaveStorage)),
		merge: (persisted: unknown, current: S): S => ({
			...current,
			...freshDefaults(),
			...(persisted as Partial<S> | undefined),
		}),
	};
}
