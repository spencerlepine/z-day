import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { describe, expect, it } from 'vitest';

/**
 * Build guard: game logic advances only in `runTick`, by `SIM_DT`. Wall-clock time must not leak
 * back in, or a recorder capturing at any speed (or a training run) would see the game run at the
 * wrong rate. Every use of a wall-clock API in `src/` (tests excluded, comments ignored) must be
 * listed below with its exact count and the reason it is safe. A new one fails the build; if it
 * is presentation outside play, audio, or debug, add it here with a reason, otherwise drive it by
 * `dt` from the loop (`PickupLogHUD`, `updateHealPopups`, `TransitionSystem.update`).
 */

const SRC = join(__dirname, '..');

/** `typeof setTimeout` (a timer handle's type) is not a use. */
const WALL_CLOCK = /(?<!typeof\s+)\b(Date\.now|performance\.now|setTimeout|setInterval|requestAnimationFrame)\b/g;

interface Allowed {
  file: string;
  call: string;
  count: number;
  reason: string;
}

const ALLOWED: Allowed[] = [
  { file: 'index.ts', call: 'requestAnimationFrame', count: 4, reason: 'the browser driver (2), and the boot overlay fade-out (2), which is before play' },
  { file: 'index.ts', call: 'setTimeout', count: 2, reason: 'removing the loading screen and boot overlay after their fades, before play' },
  { file: 'index.ts', call: 'performance.now', count: 4, reason: 'DEBUG_MODE perf stamps and the debug FPS readout fed to renderFrame' },
  { file: 'components/GamepadInput.ts', call: 'requestAnimationFrame', count: 2, reason: 'polls pads into key events for the pre-game DOM screens only' },
  { file: 'ui/components/MenuNavigation.ts', call: 'setTimeout', count: 1, reason: 'cosmetic button-press flash, also on pre-game screens where no tick runs' },
  { file: 'ui/debug/SoundDebugHUD.ts', call: 'setTimeout', count: 1, reason: 'debug overlay line expiry' },
  { file: 'ui/overlays/BootOverlay.ts', call: 'performance.now', count: 2, reason: 'boot phase timing log, before play' },
  { file: 'systems/audio/MusicSystem.ts', call: 'setTimeout', count: 1, reason: 'ambient sound scheduling: audio only, and record mode is muted' },
  { file: 'state/gameStore.ts', call: 'Date.now', count: 1, reason: 'lastSaveTimestamp: the real date shown on the save screen' },
  { file: 'systems/gameplay/ItemSystem.ts', call: 'Date.now', count: 1, reason: 'id salt for a ground item, unique against a save; not a timer' },
  { file: 'systems/actors/DogSystem.ts', call: 'Date.now', count: 1, reason: 'tame date: a cosmetic real-world timestamp and id salt; not a timer' },
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== '__tests__') out.push(...sourceFiles(path));
    } else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) {
      out.push(path);
    }
  }
  return out;
}

/** Drops block and line comments, so docblocks may name the APIs freely. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** `file → call → count` of every wall-clock use in `src/`. */
function scan(): Map<string, Map<string, number>> {
  const found = new Map<string, Map<string, number>>();
  for (const path of sourceFiles(SRC)) {
    const file = relative(SRC, path).split(/[\\/]/).join('/');
    for (const match of stripComments(readFileSync(path, 'utf8')).matchAll(WALL_CLOCK)) {
      const calls = found.get(file) ?? new Map<string, number>();
      calls.set(match[1], (calls.get(match[1]) ?? 0) + 1);
      found.set(file, calls);
    }
  }
  return found;
}

describe('wall-clock guard', () => {
  const found = scan();

  it('finds the uses it is meant to police', () => {
    expect(found.get('index.ts')?.get('requestAnimationFrame')).toBeGreaterThan(0);
  });

  it('allows no wall-clock use outside the allowlist', () => {
    const unexpected: string[] = [];
    for (const [file, calls] of found) {
      for (const [call, count] of calls) {
        const allowed = ALLOWED.find((a) => a.file === file && a.call === call);
        if (!allowed || count > allowed.count) {
          unexpected.push(`${file}: ${call} ×${count} (allowed ${allowed?.count ?? 0})`);
        }
      }
    }
    expect(unexpected, 'Gameplay must be dt-driven from runTick. If this use is safe, allowlist it with a reason in timing.test.ts').toEqual([]);
  });

  it('has no stale allowlist entries', () => {
    const stale = ALLOWED.filter((a) => (found.get(a.file)?.get(a.call) ?? 0) !== a.count)
      .map((a) => `${a.file}: ${a.call} allowed ×${a.count}, found ×${found.get(a.file)?.get(a.call) ?? 0}`);
    expect(stale).toEqual([]);
  });

  it('gives every entry a reason', () => {
    for (const a of ALLOWED) expect(a.reason.length).toBeGreaterThan(10);
  });
});
