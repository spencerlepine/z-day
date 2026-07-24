import { Howl } from 'howler';

export class SoundSystem {
  private cache = new Map<string, Howl>();

  play(path: string | null) {
    if (!path) return;
    let howl = this.cache.get(path);
    if (!howl) {
      howl = new Howl({
        src: [path],
        volume: 0.4,
        onloaderror: () => {
          console.warn(`[SoundSystem] Failed to load: ${path}`);
        },
      });
      this.cache.set(path, howl);
    }
    howl.play();
  }
}
