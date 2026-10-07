/**
 * Rng — the game's two random streams, and the only module that may call `Math.random`.
 *
 * **`simRandom`** is every roll that changes what happens: AI decisions, spawns, crits, loot, spread,
 * scatter, cooldown jitter. It is a seeded mulberry32 stream, so the simulation is a pure function of
 * the save plus the `ControllerFrame` sequence: two runs from one save fed the same frames end in the
 * same state, and a bug report's save replays.
 *
 * **`cosmeticRandom`** is every roll that only changes what is drawn or heard: particles, blood,
 * damage-number wobble, camera shake, pitch variation, animation start frames, weather. It is plain
 * `Math.random` and deliberately *not* the sim stream. Settings (blood, screen shake) and missing
 * assets skip cosmetic rolls, and a cosmetic roll drawn from the sim stream would shift every sim
 * roll after it — the cosmetics would decide the game.
 *
 * Choosing a stream at a new call site: if the value is ever read back by gameplay, or lands in the
 * save, it is `simRandom`. `rng.test.ts` fails the build on any other `Math.random` in `src/`.
 *
 * **Where the seed lives.** `globalStore.worldSeed`, minted fresh for every new world — so every new
 * game still differs (the AI player's training relies on that) while a given world is reproducible.
 * The stream's position is not persisted: it changes every tick and the save is IndexedDB, written
 * on structural change only. A load instead reseeds from `worldSeed` mixed with the saved
 * `worldClock`, which keeps the stream a pure function of the save without replaying the opening
 * rolls on every reload. `globalStore` owns all the reseed points (rehydrate, import, new game).
 *
 * Multiplayer does not lean on this: the design has the owner of a thing roll it and broadcast the
 * result (see .dev/features/MULTIPLAYER-DESIGN-DOC.md). It does make each client's own rolls
 * reproducible.
 */

/** A seeded mulberry32 generator over [0, 1). For pure functions and tests; the game uses `simRandom`. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh 32-bit world seed. The one place a new world draws its entropy. */
export function mintWorldSeed(): number {
  return Math.floor(Math.random() * 0x100000000);
}

/** Folds a resume point into a world seed — the integer bits of `salt` decide the result. */
export function mixSeed(seed: number, salt: number): number {
  return Math.imul((seed ^ Math.floor(salt * 1000)) >>> 0, 0x9e3779b1) >>> 0;
}

let sim = createRng(mintWorldSeed());

/** Restarts the sim stream at `seed`. Called by `globalStore` whenever the world it holds changes. */
export function seedSimRandom(seed: number): void {
  sim = createRng(seed);
}

/** The simulation's roll over [0, 1): anything gameplay reads back or the save stores. */
export function simRandom(): number {
  return sim();
}

/** A presentation-only roll over [0, 1): never feeds back into gameplay. */
export function cosmeticRandom(): number {
  return Math.random();
}
