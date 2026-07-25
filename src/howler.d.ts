declare module 'howler' {
  interface HowlOptions {
    src: string[];
    volume?: number;
    onloaderror?: (id: number, error: any) => void;
  }
  export class Howl {
    constructor(options: HowlOptions);
    play(): number;
    stop(): void;
    volume(vol: number, id?: number): this;
  }
}
