/**
 * SoundSystem — fire-and-forget audio playback with lazy-loaded caching and spatial falloff.
 *
 * Each unique path is loaded once on first play and cached as a Howl instance.
 * play() fires at full masterVolume. playAt() attenuates based on distance from
 * the player using linear falloff: volume = masterVolume * (1 - dist/maxDistance).
 */
import { Howl } from 'howler';
import { player } from '../../entities/actors/Player';
import { TILE_SIZE, debugRuntime } from '../../constants';
import { SoundDebugHUD } from '../../ui/debug/SoundDebugHUD';
import { resolveAssetPath } from '../../utils/assetPath';
import { cosmeticRandom } from '../../Rng';

/**
 * Global SFX mix. `maxHearingDistance` is the range beyond which a positional sound
 * is silent (and skipped entirely); volume falls off linearly to zero at that edge,
 * so distant gunfire and zombie groans stay audible but unobtrusive.
 */
export const SOUND_CONFIG = {
  masterVolume: 0.4,
  maxHearingDistance: 10 * TILE_SIZE,
};

export class SoundSystem {
  private cache = new Map<string, Howl>();
  private playing = new Set<string>();
  private unlocked = false;

  constructor() {
    // Browsers block audio until the user interacts with the page, so playback is
    // suppressed entirely until the first gesture rather than failing silently.
    const unlock = () => {
      this.unlocked = true;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }

  /**
   * Plays a sound at full volume, ignoring position — use for UI and player actions.
   * `pitchVariation` is the same ± rate jitter as `playAt`'s, for a sound the player fires
   * repeatedly (a gunshot) that would otherwise read as one sample on loop.
   */
  play(path: string | null, pitchVariation = 0) {
    if (!path || !this.unlocked) return;
    const howl = this.getOrLoad(path);
    const id = howl.play();
    howl.volume(SOUND_CONFIG.masterVolume, id);
    if (pitchVariation > 0) howl.rate(1 + (cosmeticRandom() * 2 - 1) * pitchVariation, id);
    this.debugPlay(howl, path);
  }

  /**
   * Plays a sound attenuated by its distance from the player. Out-of-range is silent.
   *
   * `pitchVariation` re-pitches each playback by ±that fraction (0.1 = ±10%), so a sound
   * fired repeatedly — an explosion, a gunshot — doesn't read as the same sample on loop.
   * It's Howler's per-instance playback rate, so it shifts speed with pitch; keep it small.
   */
  playAt(path: string | null, worldX: number, worldY: number, pitchVariation = 0) {
    if (!path || !this.unlocked) return;
    const volume = this.volumeAt(worldX, worldY);
    if (volume === null) return;

    const howl = this.getOrLoad(path);
    const id = howl.play();
    howl.volume(volume, id);
    if (pitchVariation > 0) howl.rate(1 + (cosmeticRandom() * 2 - 1) * pitchVariation, id);
    this.debugPlay(howl, path);
  }

  /**
   * Positional playback that won't overlap itself for a given `key` (typically an
   * entity id) until the current instance finishes — keeps rapid hits on one enemy
   * from stacking the same hurt sound into a distorted blare.
   */
  playAtOnce(path: string | null, worldX: number, worldY: number, key: string) {
    if (!path || !this.unlocked || this.playing.has(key)) return;
    this.playing.add(key);

    const volume = this.volumeAt(worldX, worldY);
    if (volume === null) { this.playing.delete(key); return; }

    const howl = this.getOrLoad(path);
    const id = howl.play();
    howl.volume(volume, id);
    this.debugPlay(howl, path);
    (howl as any).once('end', () => this.playing.delete(key), id);
  }

  /**
   * Volume for a sound at a world position after linear distance falloff, or null if
   * it's beyond hearing range and shouldn't be played at all.
   */
  private volumeAt(worldX: number, worldY: number): number | null {
    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const dx = worldX - playerCX;
    const dy = worldY - playerCY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist >= SOUND_CONFIG.maxHearingDistance) return null;

    const falloff = 1 - dist / SOUND_CONFIG.maxHearingDistance;
    return SOUND_CONFIG.masterVolume * falloff;
  }

  private debugPlay(howl: Howl, path: string): void {
    if (!debugRuntime.overlayEnabled) return;
    if (howl.state() === 'loaded') {
      SoundDebugHUD.show(path, (howl.duration() || 1) * 1000);
    } else {
      howl.once('load', () => {
        SoundDebugHUD.show(path, (howl.duration() || 1) * 1000);
      });
    }
  }

  private getOrLoad(path: string): Howl {
    let howl = this.cache.get(path);
    if (!howl) {
      howl = new Howl({
        src: [resolveAssetPath(path)],
        volume: SOUND_CONFIG.masterVolume,
        onloaderror: () => {
          console.warn(`[SoundSystem] Failed to load: ${path}`);
        },
      });
      this.cache.set(path, howl);
    }
    return howl;
  }
}
