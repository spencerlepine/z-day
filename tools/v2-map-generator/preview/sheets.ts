import { servedFile } from '../../../content/servedPaths.ts';

interface Tileset {
  name: string;
  image: string;
  firstgid: number;
  columns: number;
  rows: number;
  loading?: Promise<void>;
  img?: HTMLImageElement;
  colors?: Float32Array;
}

interface SheetMap {
  layers: { data: number[] }[];
}

export type Sheets = Awaited<ReturnType<typeof loadSheets>>;

// Tile sheets: gid → sheet lookup, on-demand image loading, and per-tile source rects and average colours.
// Ground sheets (tilesets.json), plus the object sheets the world uses (`objects`, from world.json).
export async function loadSheets(report: (msg: string) => void, objects: Tileset[] = []) {
  // gid → tileset, by binary search over firstgid, as TilesetSystem's range test.
  const ground = (await (await fetch(`/${servedFile('/sprites/tiles/ground/tilesets.json')}`)).json()).tilesets as Tileset[];
  const tilesets = [...ground, ...objects]
    .filter((ts) => typeof ts.firstgid === 'number' && ts.columns > 0 && ts.rows > 0)
    .sort((a, b) => a.firstgid - b.firstgid);
  function owner(gid: number): Tileset | null {
    let lo = 0;
    let hi = tilesets.length - 1;
    let found: Tileset | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tilesets[mid].firstgid <= gid) {
        found = tilesets[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found && gid < found.firstgid + found.columns * found.rows ? found : null;
  }

  // Only the sheets a view's maps use are loaded.
  function ensureSheets(list: SheetMap[]) {
    const need = new Set<Tileset | null>();
    for (const m of list) for (const l of m.layers) for (const gid of new Set(l.data)) if (gid) need.add(owner(gid));
    need.delete(null);
    return Promise.all(
      ([...need] as Tileset[]).map(
        (ts) =>
          (ts.loading ??= new Promise<void>((done) => {
            const img = new Image();
            img.onload = () => {
              ts.img = img;
              done();
            };
            img.onerror = () => {
              report(`missing sheet ${ts.image} (${ts.name})`);
              done();
            };
            img.src = `/${servedFile(ts.image)}`;
          })),
      ),
    );
  }

  // gid → [img, sx, sy, sw, sh], or null for an empty or unknown id.
  const sources = new Map<number, [HTMLImageElement, number, number, number, number] | null>();
  function sourceOf(gid: number) {
    if (sources.has(gid)) return sources.get(gid)!;
    const ts = owner(gid);
    let s: [HTMLImageElement, number, number, number, number] | null = null;
    if (ts?.img) {
      const local = gid - ts.firstgid;
      const sw = ts.img.width / ts.columns;
      const sh = ts.img.height / ts.rows;
      s = [ts.img, (local % ts.columns) * sw, Math.floor(local / ts.columns) * sh, sw, sh];
    }
    sources.set(gid, s);
    return s;
  }

  // gid → its tile's average colour, premultiplied [r, g, b, a] in 0..1, for zoomed-out levels.
  function sheetColors(ts: Tileset & { img: HTMLImageElement }) {
    const w = ts.img.width;
    const h = ts.img.height;
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(ts.img, 0, 0);
    const px = g.getImageData(0, 0, w, h).data;
    const tw = Math.floor(w / ts.columns);
    const th = Math.floor(h / ts.rows);
    const n = tw * th;
    const out = new Float32Array(ts.columns * ts.rows * 4);
    for (let t = 0; t < ts.columns * ts.rows; t++) {
      const x0 = (t % ts.columns) * tw;
      const y0 = Math.floor(t / ts.columns) * th;
      let r = 0;
      let gr = 0;
      let b = 0;
      let a = 0;
      for (let y = y0; y < y0 + th; y++) {
        for (let i = (y * w + x0) * 4, end = i + tw * 4; i < end; i += 4) {
          const al = px[i + 3];
          r += px[i] * al;
          gr += px[i + 1] * al;
          b += px[i + 2] * al;
          a += al;
        }
      }
      out.set([r / (65025 * n), gr / (65025 * n), b / (65025 * n), a / (255 * n)], t * 4);
    }
    return out;
  }
  const colors = new Map<number, Float32Array | null>();
  function colorOf(gid: number) {
    if (colors.has(gid)) return colors.get(gid)!;
    const ts = owner(gid);
    let c: Float32Array | null = null;
    if (ts?.img) {
      ts.colors ??= sheetColors(ts as Tileset & { img: HTMLImageElement });
      const local = (gid - ts.firstgid) * 4;
      if (ts.colors[local + 3] > 0) c = ts.colors.subarray(local, local + 4);
    }
    colors.set(gid, c);
    return c;
  }

  return { ensureSheets, sourceOf, colorOf };
}
