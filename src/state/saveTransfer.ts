/**
 * Save Transfer — export the persisted game state to a .json file on the player's
 * device, and import one back.
 *
 * The save is sharded across two stores (player-private `gameStore`, shared-world
 * `globalStore` — see globalStore.ts), but the exported file stays ONE flat snapshot
 * of both: the keys of `DEFAULT_GAME_STATE` and `DEFAULT_GLOBAL_STATE` side by side,
 * so a save is still one file. Store actions are not serializable and are skipped.
 *
 * Import is deliberately *lenient about missing fields and strict about wrong ones*:
 * it starts from a fresh copy of each store's defaults and recursively overlays the
 * file's values on top. A field the file omits keeps its default, so a save written
 * by an older build still loads against a newer schema without a migration step. A
 * field whose type doesn't match the default is dropped rather than trusted. On the
 * way back in, each field is routed to the store that owns it.
 *
 * `version` rides along in the file so future builds can branch on it if the schema
 * ever changes in a way merging can't absorb. Nothing reads it today.
 */
import { DEFAULT_GAME_STATE, freshDefaultState, gameStore, SaveSnapshot } from './gameStore';
import { DEFAULT_GLOBAL_STATE, freshDefaultGlobalState, GlobalSaveSnapshot, globalStore } from './globalStore';
import { resetCamouflage } from '../systems/actors/PlayerCamouflage';

export type { SaveSnapshot };

/** The exported file's shape: both shards, flat. */
export type TransferSnapshot = SaveSnapshot & GlobalSaveSnapshot;

export interface ImportResult {
  ok: boolean;
  /** Player-facing one-liner, shown in the SaveDataScreenUI feedback line. */
  message: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Recursively overlays `incoming` onto `defaults`, returning a new value.
 *
 * - keys absent from `incoming` keep the default
 * - keys unknown to `defaults` are kept only where `defaults` is an open-ended map
 *   (an empty object — e.g. `visitedLocations`), otherwise dropped as junk
 * - a value whose type disagrees with the default is dropped
 * - arrays are replaced wholesale, never merged element-wise
 */
function mergeWithDefaults(defaults: unknown, incoming: unknown): unknown {
  if (incoming === undefined) return defaults;

  if (Array.isArray(defaults)) {
    return Array.isArray(incoming) ? incoming : defaults;
  }

  if (isPlainObject(defaults)) {
    if (!isPlainObject(incoming)) return defaults;
    const merged: Record<string, unknown> = { ...defaults };
    const isOpenMap = Object.keys(defaults).length === 0;
    for (const [key, value] of Object.entries(incoming)) {
      if (key in defaults) {
        merged[key] = mergeWithDefaults(defaults[key], value);
      } else if (isOpenMap) {
        merged[key] = value;
      }
    }
    return merged;
  }

  // Primitives. A null default (lastSaveTimestamp) has no type to compare against,
  // so anything non-object is accepted there.
  if (defaults === null) return isPlainObject(incoming) ? defaults : incoming;
  if (incoming === null) return defaults;
  return typeof incoming === typeof defaults ? incoming : defaults;
}

/** Picks the persisted fields out of both live stores, dropping the action functions. */
function snapshotPersistedState(): TransferSnapshot {
  const state = gameStore.getState() as unknown as Record<string, unknown>;
  const globalState = globalStore.getState() as unknown as Record<string, unknown>;
  const snapshot: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_GAME_STATE)) {
    snapshot[key] = state[key];
  }
  for (const key of Object.keys(DEFAULT_GLOBAL_STATE)) {
    snapshot[key] = globalState[key];
  }
  return snapshot as TransferSnapshot;
}

/** `zday-save-v0.1.17-2026-07-30.json` */
function buildFilename(version: string): string {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `zday-save-${version}-${date}.json`;
}

/**
 * Downloads the current save as a .json file via an object URL. Returns false when
 * there is nothing to export (no save yet) — the caller keeps the button disabled in
 * that case, so this is a backstop.
 */
export function exportSave(): boolean {
  const snapshot = snapshotPersistedState();
  if (!snapshot.lastSaveTimestamp) return false;

  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildFilename(snapshot.version);
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Parses a save file and, only if it is valid, replaces the persisted state with it.
 * A rejected file leaves the current save completely untouched.
 */
export async function importSave(file: File): Promise<ImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { ok: false, message: 'Import failed: file is not valid JSON.' };
  }

  if (!isPlainObject(parsed) || typeof parsed.version !== 'string' || typeof parsed.currentMap !== 'string') {
    return { ok: false, message: 'Import failed: not a Z-Day save file.' };
  }

  // Merge against a fresh copy of each shard: mergeWithDefaults hands back the default
  // sub-objects where the incoming save is missing a field, and those must not be shared
  // instances. Each shard's merge only picks up the keys its own defaults declare, so the
  // one flat file splits cleanly.
  const mergedPlayer = mergeWithDefaults(freshDefaultState(), parsed) as SaveSnapshot;
  const mergedGlobal = mergeWithDefaults(freshDefaultGlobalState(), parsed) as GlobalSaveSnapshot;
  globalStore.getState().replaceGlobalSave(mergedGlobal);
  gameStore.getState().replaceSave(mergedPlayer);
  resetCamouflage();
  return { ok: true, message: `Imported ${file.name}` };
}

/**
 * Opens the browser's file picker and resolves with the chosen file, or null if the
 * player dismissed the dialog without picking one.
 */
export function pickSaveFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    // `cancel` fires on dismissal in modern browsers; without it the promise would
    // never settle and the confirm dialog would never be reachable again.
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    input.addEventListener('change', () => {
      const file = input.files?.[0] ?? null;
      input.remove();
      resolve(file);
    });
    document.body.appendChild(input);
    input.click();
  });
}
