# 01 — Retained memory: where the heap actually is

## Headline: I could not reproduce 120–130 MB

Every measurement, overlay either way, post-GC: **16.8 – 20.5 MB JS heap.** This is the
same metric the in-game overlay prints (`DebugHud.ts:59` reads
`performance.memory.usedJSHeapSize`).

Three independent attempts to reach 120 MB:

1. **3-minute soak**, continuous movement + combat (`--soak 180`): heap **flat at
   17.8–18.5 MB**. Not a slow leak climbing to 120 MB.
2. **GPU texture memory** — measured directly by hooking `texImage2D`
   (`tools/play-tester/texprobe.mjs`): **30 uploads, 45.5 MB decoded RGBA**, of which
   **44.2 MB is 11 textures ≥512px**. This is real, but it lives in GPU/renderer memory
   and does **not** appear in `performance.memory`, so it cannot be what the overlay
   showed.
3. **OS RSS** — dominated by unrelated Chrome processes (2.4 GB with other tabs open);
   not attributable to the game.

JS heap (~18 MB) + GPU textures (~45 MB) ≈ **63 MB** — still short of 120–130, and no
single readout in the game sums them.

**Most likely explanation:** the reported figure came from a browser Task Manager or
DevTools row (which includes renderer, GPU, extensions, and devtools overhead), not the
game's own `MEM:` line. The overlay shows `used / total`, and `totalJSHeapSize` measured
25.7–30.3 MB here — the larger of the two numbers, but still nowhere near 120 MB.

**This is the one open question I could not close.** See SUMMARY.md.

## Retained-heap breakdown (measured where marked, estimated otherwise)

| Component | Size | How established |
|---|---|---|
| **JS heap total, in-game** | **16.8 MB** (overlay off) | measured, post-GC, repeated |
| ↳ debug overlay, when on | +2.5 MB | measured (19.1–19.7 vs 16.8) |
| ↳ per live enemy | ~46 KB | measured, linear fit 35→814 enemies |
| **GPU textures actually uploaded** | **45.5 MB** | measured via `texImage2D` hook |
| ↳ 11 textures ≥512px | 44.2 MB (97% of it) | measured — 9 × 1024², 2 × 896×1200 |
| ↳ everything else (19 textures) | 1.3 MB | measured |
| Audio (Howler decoded PCM) | small, lazy | code: `SoundSystem.ts:111` caches per path, nothing preloaded |
| Map chunks + collider caches | ~2–4 MB est. | 10 maps, 612 KB JSON; `solidGridCache` uses `Uint8Array` |

## Confirmed defects — all three fixed

### 1. `AnimationSystem.states` grew unbounded (measured, fixed)

`AnimationSystem.states` (`AnimationSystem.ts:31`) is keyed by entity id. `play()`
(`:71`) inserts with a **unique, never-reused** id for every enemy
(`EnemySystem.ts:303`), dog (`DogSystem.ts:876`), and effect particle
(`EffectSystem.ts:71`, id `${sheetName}_${nextId++}`). The only `delete` is in `reset()`,
whose sole caller was `PlayerSystem.ts:374`. So every enemy killed and every blood/dust
particle emitted left a permanent entry.

**Measured before** (3-min soak, live enemies pinned at 35): `animStates` climbed
**179 → 235**, monotonically, never dropping.

**Measured after**: `animStates` tracks live entities and stays **bounded at 38**. Across
a map transition mid-soak it correctly collapsed 38 → 11 and rebuilt — proving the
`clearAll` release path works.

Heap effect was small in absolute terms (~100 bytes/entry) which is why the 18 MB total
looked flat. But it grows for the entire session with no ceiling, so over a long real
play session (and especially with heavy particle use) it is a genuine leak. Fixed at all
three sites.

### 2. One-shot ambient `Howl`s were never unloaded (fixed)

`MusicSystem.playRandomAmbient` (`MusicSystem.ts:180`) constructs a **fresh `Howl` per
playback** — bypassing its own `getOrLoad` cache (`:239`) — and never unloads it. Howler
retains every constructed instance in its global registry, so each ambient playback
permanently held a decoded buffer from the 28 MB `sfx/background` set. One leak every
10–60 s of play, unbounded.

Fixed by releasing on completion (`once('end')` / `once('loaderror')` → `unload()`).
Verified by construction and by build + play-test; not separately quantified in MB,
because the growth rate is too slow to isolate in a 3-minute window. Reported as
code-verified, not measured.

### 3. `unload()` was missing from the Howler type shim

`src/howler.d.ts` is a hand-written declaration and omitted `unload()`, which exists at
runtime. Added, with a doc comment.

## Claims from the audit I checked and did NOT act on

- **"43 × 1024×1024 PNGs = ~164 MB eagerly decoded, this is the entire problem."**
  The 43 files and their dimensions are **real** (verified with `file`). But the "~164 MB
  at boot" figure is **not what happens**: only **30 textures / 45.5 MB** were actually
  uploaded in a real session, 9 of them 1024². `preloadAll()` does eagerly resolve every
  globbed sheet, so the rest is latent cost that materialises as the player meets more
  content — but the boot cost was overstated by ~3.6×. Also, the user explicitly deferred
  asset optimisation. Deferred to `04-recommended-not-implemented.md`.
- **"Map caches never evicted / `unloadChunk` is dead code."** True, and benign at 10
  maps / 612 KB. Not worth the eviction-bug risk. No action.
- **"Not calling `sprite.destroy()` on enemies is correct."** Agreed — textures are
  shared atlas frames owned by `SpriteAtlas`/`AnimationSystem`; destroying them would
  corrupt other users. No action.
