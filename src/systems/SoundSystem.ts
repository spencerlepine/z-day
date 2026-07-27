/**
 * SoundSystem — fire-and-forget audio playback with lazy-loaded caching and spatial falloff.
 *
 * Each unique path is loaded once on first play and cached as a Howl instance.
 * play() fires at full masterVolume. playAt() attenuates based on distance from
 * the player using linear falloff: volume = masterVolume * (1 - dist/maxDistance).
 */
import { Howl } from 'howler';
import { gameStore } from '../state/gameStore';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { TILE_SIZE, DEBUG_MODE } from '../constants';
import { SoundDebugOverlay } from '../ui/SoundDebugOverlay';

export const SOUND_CONFIG = {
  masterVolume: 0.4,
  maxHearingDistance: 8 * TILE_SIZE,
};

export class SoundSystem {
  private cache = new Map<string, Howl>();
  private playing = new Set<string>();
  private unlocked = false;

  constructor() {
    const unlock = () => {
      this.unlocked = true;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }

  play(path: string | null) {
    if (!path || !this.unlocked) return;
    const howl = this.getOrLoad(path);
    const id = howl.play();
    howl.volume(SOUND_CONFIG.masterVolume, id);
    this.debugPlay(howl, path);
  }

  playAt(path: string | null, worldX: number, worldY: number) {
    if (!path || !this.unlocked) return;
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const dx = worldX - playerCX;
    const dy = worldY - playerCY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist >= SOUND_CONFIG.maxHearingDistance) return;

    const falloff = 1 - dist / SOUND_CONFIG.maxHearingDistance;
    const volume = SOUND_CONFIG.masterVolume * falloff;

    const howl = this.getOrLoad(path);
    const id = howl.play();
    howl.volume(volume, id);
    this.debugPlay(howl, path);
  }

  playAtOnce(path: string | null, worldX: number, worldY: number, key: string) {
    if (!path || !this.unlocked || this.playing.has(key)) return;
    this.playing.add(key);
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const dx = worldX - playerCX;
    const dy = worldY - playerCY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist >= SOUND_CONFIG.maxHearingDistance) { this.playing.delete(key); return; }

    const falloff = 1 - dist / SOUND_CONFIG.maxHearingDistance;
    const volume = SOUND_CONFIG.masterVolume * falloff;

    const howl = this.getOrLoad(path);
    const id = howl.play();
    howl.volume(volume, id);
    this.debugPlay(howl, path);
    (howl as any).once('end', () => this.playing.delete(key), id);
  }

  private debugPlay(howl: Howl, path: string): void {
    if (!DEBUG_MODE) return;
    if (howl.state() === 'loaded') {
      SoundDebugOverlay.show(path, (howl.duration() || 1) * 1000);
    } else {
      howl.once('load', () => {
        SoundDebugOverlay.show(path, (howl.duration() || 1) * 1000);
      });
    }
  }

  private getOrLoad(path: string): Howl {
    let howl = this.cache.get(path);
    if (!howl) {
      howl = new Howl({
        src: [path],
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
