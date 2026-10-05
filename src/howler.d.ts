declare module 'howler' {
  interface HowlOptions {
    src: string[];
    volume?: number;
    loop?: boolean;
    onloaderror?: (id: number, error: any) => void;
  }
  export class Howl {
    constructor(options: HowlOptions);
    play(): number;
    stop(id?: number): this;
    pause(id?: number): this;
    volume(vol: number, id?: number): this;
    /** Playback rate (1 = normal). Pitch and speed shift together. */
    rate(rate: number, id?: number): this;
    fade(from: number, to: number, duration: number, id?: number): this;
    loop(loop?: boolean, id?: number): boolean | this;
    playing(id?: number): boolean;
    duration(id?: number): number;
    seek(seek?: number, id?: number): number | this;
    state(): 'unloaded' | 'loading' | 'loaded';
    /** Frees the decoded buffer and drops the Howl from Howler's global registry. */
    unload(): void;
    once(event: string, fn: () => void, id?: number): this;
    on(event: string, fn: () => void, id?: number): this;
    off(event: string, fn?: () => void, id?: number): this;
  }
  export const Howler: {
    ctx: AudioContext;
    volume(vol?: number): number;
    mute(muted: boolean): void;
  };
}
