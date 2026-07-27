import { Howl } from 'howler';
import { DEBUG_MODE } from '../constants';
import { SoundDebugOverlay } from '../ui/SoundDebugOverlay';

export enum MusicPriority {
  AMBIENT = 0,
  COMBAT = 1,
  BOSS = 2,
}

let _instance: MusicSystem | null = null;

export function getMusicSystem(): MusicSystem {
  if (!_instance) throw new Error('MusicSystem not initialized');
  return _instance;
}

interface MusicTrack {
  path: string;
  howl: Howl;
  priority: MusicPriority;
}

const FADE_MS = 1500;
const MUSIC_VOLUME = 0.3;
const AMBIENT_VOLUME = 0.25;
const AMBIENT_INTERVAL_MIN = 4000;
const AMBIENT_INTERVAL_MAX = 12000;

export class MusicSystem {
  private current: MusicTrack | null = null;
  private musicAmbient: MusicTrack | null = null;
  private cache = new Map<string, Howl>();

  private ambientSounds: string[] = [];
  private ambientTimer: ReturnType<typeof setTimeout> | null = null;

  private unlocked = false;
  private pendingMusic: string | null = null;
  private pendingAmbient: string[] = [];

  constructor() {
    _instance = this;
    this.waitForGesture();
  }

  private waitForGesture() {
    const unlock = () => {
      this.unlocked = true;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      if (this.pendingMusic !== null) {
        this.playMusic(this.pendingMusic);
        this.pendingMusic = null;
      }
      if (this.pendingAmbient.length > 0) {
        this.setAmbientSounds(this.pendingAmbient);
        this.pendingAmbient = [];
      }
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }

  // --- Music layer (loops forever) ---

  playMusic(path: string | null) {
    if (!path) {
      this.pendingMusic = null;
      this.stopMusic();
      return;
    }
    if (!this.unlocked) {
      this.pendingMusic = path;
      return;
    }
    if (this.musicAmbient?.path === path) return;

    this.stopMusic();
    const howl = this.getOrLoad(path);
    this.musicAmbient = { path, howl, priority: MusicPriority.AMBIENT };

    if (!this.current || this.current.priority <= MusicPriority.AMBIENT) {
      if (DEBUG_MODE) console.log(`[MusicSystem] Playing music: ${path}`);
      this.crossfadeTo(this.musicAmbient);
    }
  }

  stopMusic() {
    if (this.musicAmbient) {
      if (this.current === this.musicAmbient) {
        this.fadeOutCurrent();
      }
      this.musicAmbient = null;
    }
  }

  playOverride(path: string, priority: MusicPriority) {
    if (this.current?.path === path && this.current.priority === priority) return;

    const howl = this.getOrLoad(path);
    const track: MusicTrack = { path, howl, priority };
    this.crossfadeTo(track);
  }

  stopOverride() {
    if (this.current && this.current.priority > MusicPriority.AMBIENT) {
      this.fadeOutCurrent();
      if (this.musicAmbient) {
        this.crossfadeTo(this.musicAmbient);
      }
    }
  }

  // --- Ambient sound layer (intermittent random playback) ---

  setAmbientSounds(paths: string[]) {
    if (!this.unlocked) {
      this.pendingAmbient = paths;
      return;
    }
    this.stopAmbientSounds();
    this.ambientSounds = paths;
    if (paths.length > 0) {
      this.scheduleNextAmbient();
    }
  }

  stopAmbientSounds() {
    if (this.ambientTimer !== null) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
    this.ambientSounds = [];
  }

  private scheduleNextAmbient() {
    const delay = AMBIENT_INTERVAL_MIN + Math.random() * (AMBIENT_INTERVAL_MAX - AMBIENT_INTERVAL_MIN);
    this.ambientTimer = setTimeout(() => {
      this.playRandomAmbient();
      if (this.ambientSounds.length > 0) {
        this.scheduleNextAmbient();
      }
    }, delay);
  }

  private playRandomAmbient() {
    if (this.ambientSounds.length === 0) return;
    const path = this.ambientSounds[Math.floor(Math.random() * this.ambientSounds.length)];
    if (DEBUG_MODE) console.log(`[MusicSystem] Playing ambient sound: ${path}`);
    const howl = new Howl({
      src: [path],
      volume: AMBIENT_VOLUME,
      loop: false,
    });
    howl.play();
    if (DEBUG_MODE) {
      const showWhenReady = () => SoundDebugOverlay.show(path, (howl.duration() || 3) * 1000);
      if (howl.state() === 'loaded') showWhenReady();
      else howl.once('load', showWhenReady);
    }
  }

  // --- Internals ---

  private crossfadeTo(track: MusicTrack) {
    if (this.current && this.current !== track) {
      const outgoing = this.current;
      outgoing.howl.fade(MUSIC_VOLUME, 0, FADE_MS);
      outgoing.howl.once('fade', () => {
        if (this.current !== outgoing) {
          outgoing.howl.stop();
        }
      });
    }

    track.howl.volume(0);
    track.howl.loop(true);
    if (!track.howl.playing()) {
      track.howl.play();
      const seekRandom = () => {
        const dur = track.howl.duration();
        if (dur > 0) track.howl.seek(Math.random() * dur);
      };
      if (track.howl.state() === 'loaded') seekRandom();
      else track.howl.once('load', seekRandom);
      if (DEBUG_MODE) {
        const showWhenReady = () => SoundDebugOverlay.show(track.path, 4000);
        if (track.howl.state() === 'loaded') showWhenReady();
        else track.howl.once('load', showWhenReady);
      }
    }
    track.howl.fade(0, MUSIC_VOLUME, FADE_MS);
    this.current = track;
  }

  private fadeOutCurrent() {
    if (!this.current) return;
    const outgoing = this.current;
    outgoing.howl.fade(MUSIC_VOLUME, 0, FADE_MS);
    outgoing.howl.once('fade', () => {
      outgoing.howl.stop();
    });
    this.current = null;
  }

  private getOrLoad(path: string): Howl {
    let howl = this.cache.get(path);
    if (!howl) {
      howl = new Howl({
        src: [path],
        volume: 0,
        loop: true,
        onloaderror: () => {
          console.warn(`[MusicSystem] Failed to load: ${path}`);
        },
      });
      this.cache.set(path, howl);
    }
    return howl;
  }
}
