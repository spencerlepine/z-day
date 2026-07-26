import { Howl } from 'howler';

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

export class MusicSystem {
  private current: MusicTrack | null = null;
  private ambient: MusicTrack | null = null;
  private cache = new Map<string, Howl>();

  constructor() {
    _instance = this;
  }

  playAmbient(path: string | null) {
    if (!path) {
      this.stopAmbient();
      return;
    }
    if (this.ambient?.path === path) return;

    this.stopAmbient();
    const howl = this.getOrLoad(path);
    this.ambient = { path, howl, priority: MusicPriority.AMBIENT };

    if (!this.current || this.current.priority <= MusicPriority.AMBIENT) {
      this.crossfadeTo(this.ambient);
    }
  }

  stopAmbient() {
    if (this.ambient) {
      if (this.current === this.ambient) {
        this.fadeOutCurrent();
      }
      this.ambient = null;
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
      if (this.ambient) {
        this.crossfadeTo(this.ambient);
      }
    }
  }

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
