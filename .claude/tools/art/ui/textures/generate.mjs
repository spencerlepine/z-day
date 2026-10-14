// Generates the "Bunker" UI chrome textures into content/art-v2/ui/ (chrome/, prompts/, hud/map/). Dependency-free: seeded
// noise + ASCII pixel grids, written through a minimal PNG encoder. Output is deterministic, so a
// rerun only changes the PNGs whose recipe changed. See README.md.
// Usage (repo root): node .claude/tools/art/ui/textures/generate.mjs
// Quick look:        node .claude/tools/art/ui/textures/generate.mjs --preview-only [name-part ...]
//   only the textures whose file name contains a name-part (default: the first one), 8x, into this
//   tool's output/preview-only/; content/art-v2 is not touched.
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

// The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: path.dirname(fileURLToPath(import.meta.url)),
  encoding: 'utf8',
}).trim();
const ARGS = process.argv.slice(2);
const PREVIEW = ARGS.includes('--preview-only');
const ONLY = ARGS.filter((a) => !a.startsWith('--'));
const OUT = PREVIEW
  ? path.join(path.dirname(fileURLToPath(import.meta.url)), 'output/preview-only')
  : path.join(ROOT, 'content/art-v2/ui');
fs.mkdirSync(OUT, { recursive: true });

/*
 * Palette. Mirrors UI_THEME in src/ui/styles/SharedStyles.ts (borderDark, cornerMark, rust, rustDark,
 * brass, statBarHunger) plus the rivet's own metal ramp — retune the two together.
 */
const C = {
  borderDark: '#0a0f09',
  cornerMark: '#c5c3aa',
  rust: '#7a5236',
  rustMid: '#6a4630',
  rustDark: '#58442a',
  brass: '#92764d',
  hazardDark: '#22241d',
  rivetLit: '#a7a58c',
  rivetHigh: '#808470',
  rivet: '#5f6150',
  rivetShade: '#3c3d33',
};

/* ═══ Minimal PNG encoder (RGBA, no filtering) ═══ */
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** `px(x, y)` returns `[r, g, b, a]` or null for transparent. */
function png(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) raw.set(px(x, y) || [0, 0, 0, 0], y * (w * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const rgba = (hex, a = 255) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(a);
let seed = 1;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
let previewed = 0;
function write(name, w, h, px) {
  if (PREVIEW) {
    // Pixels are still evaluated in png()'s order, so the shared rnd() stream matches a full run.
    const cells = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(px(x, y));
    if (ONLY.length ? !ONLY.some((o) => name.includes(o)) : previewed > 0) return;
    previewed++;
    const k = 8;
    fs.writeFileSync(path.join(OUT, path.basename(name)), png(w * k, h * k, (x, y) => cells[Math.floor(y / k) * w + Math.floor(x / k)]));
    console.log('preview:', path.join(OUT, path.basename(name)));
    return;
  }
  // `name` is the path under content/art-v2/ui (`chrome/rivet.png`), so its folder may not exist yet.
  fs.mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true });
  fs.writeFileSync(path.join(OUT, name), png(w, h, px));
  console.log('wrote', name);
}

/** Value noise on a wrapping grid, so a tile repeats without a seam. */
function tilingNoise(size, cell) {
  const n = size / cell;
  const g = Array.from({ length: n * n }, () => rnd());
  const at = (i, j) => g[((j + n) % n) * n + ((i + n) % n)];
  return (x, y) => {
    const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * tx;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * tx;
    return a + (b - a) * ty;
  };
}

/*
 * Grime: pitting gathered in corrosion patches rather than an even salt-and-pepper, a few short
 * light scratches, and almost nothing between patches. Two discrete alpha steps, never a ramp.
 */
function grime(name, { seedFrom, patch, dense, sparse, scratches, dark }) {
  seed = seedFrom;
  const blot = tilingNoise(32, 8);
  const fine = Array.from({ length: 32 * 32 }, () => rnd());
  const lit = new Set();
  for (let k = 0; k < scratches; k++) {
    const x0 = Math.floor(rnd() * 32), y0 = Math.floor(rnd() * 32), len = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < len; i++) lit.add(`${(x0 + i) % 32},${y0}`);
  }
  write(name, 32, 32, (x, y) => {
    const b = blot(x, y), f = fine[y * 32 + x];
    if (lit.has(`${x},${y}`)) return rgba(C.cornerMark, 40);
    if (b > patch + 0.08 && f < dense) return rgba(C.borderDark, dark[1]);
    if (b > patch && f < dense * 0.7) return rgba(C.borderDark, dark[0]);
    if (f < sparse) return rgba(C.borderDark, dark[0]);
    return null;
  });
}
grime('chrome/grime-frame.png', { seedFrom: 118785, patch: 0.6, dense: 0.55, sparse: 0.025, scratches: 4, dark: [80, 140] });
grime('chrome/grime-face.png', { seedFrom: 110866, patch: 0.68, dense: 0.35, sparse: 0.008, scratches: 0, dark: [44, 76] });

/* Rust streaks: a few bleed points that drip downward, darkening and thinning as they run. */
{
  seed = 4242;
  const ramp = [C.rust, C.rustMid, C.rustDark];
  const map = new Map();
  for (let s = 0; s < 5; s++) {
    const x0 = Math.floor(rnd() * 32), y0 = Math.floor(rnd() * 32), len = 4 + Math.floor(rnd() * 11);
    for (let k = 0; k < len; k++) {
      const y = (y0 + k) % 32;
      const band = k < 2 ? 0 : k < len * 0.6 ? 1 : 2;
      map.set(`${x0},${y}`, rgba(ramp[band], k < 2 ? 150 : k < len * 0.6 ? 110 : 70));
      if (k < 2) map.set(`${(x0 + 1) % 32},${y}`, rgba(C.rustMid, 100));
      if (k === 0) map.set(`${(x0 + 31) % 32},${y}`, rgba(C.rustDark, 80));
    }
  }
  write('chrome/rust-streak.png', 32, 32, (x, y) => map.get(`${x},${y}`) || null);
}

/* Rust bleed: drips running down from the top edge of a window face. 48×20, repeats along x. */
{
  seed = 99;
  const map = new Map();
  for (let x = 0; x < 48; x++) if (rnd() < 0.55) map.set(`${x},0`, rgba(C.rustDark, 90));
  for (let s = 0; s < 6; s++) {
    const x0 = Math.floor(rnd() * 48), len = 3 + Math.floor(rnd() * 16);
    for (let k = 0; k < len; k++) {
      map.set(`${x0},${k}`, rgba(k < 3 ? C.rustMid : C.rustDark, k < len * 0.4 ? 96 : k < len * 0.75 ? 64 : 36));
      if (k < len * 0.3) map.set(`${(x0 + 1) % 48},${k}`, rgba(C.rustDark, 54));
    }
  }
  write('chrome/rust-bleed.png', 48, 20, (x, y) => map.get(`${x},${y}`) || null);
}

/* Sprites from ASCII grids; '.' is transparent. */
const KEY = { o: C.borderDark, H: C.rivetLit, L: C.rivetHigh, M: C.rivet, D: C.rivetShade, r: C.rust };
function sprite(name, rows) {
  write(name, rows[0].length, rows.length, (x, y) => (rows[y][x] === '.' ? null : rgba(KEY[rows[y][x]])));
}
sprite('chrome/rivet.png', ['.ooo.', 'oHLMo', 'oLMDo', 'oMDro', '.ooo.']);
sprite('chrome/rivet-small.png', ['.oo.', 'oHMo', 'oMDo', '.oo.']);
sprite('chrome/chevron.png', ['...H', '..HL', '.HL.', 'HL..', '.HL.', '..HL', '...H']);

/* Hazard stripe: a stair-stepped 45° band, so no diagonal is ever anti-aliased. 8×8, repeats. */
write('chrome/hazard.png', 8, 8, (x, y) => rgba((x + y) % 8 < 4 ? C.brass : C.hazardDark));

/*
 * ═══ Radar badge (minimap HUD, radar mode) ═══
 * A 10×10 pixel scope for the tab bolted onto the minimap's corner: range ring, cross hairs, a
 * sage sweep and one hostile contact. Drawn for its size — the radar item's own 1024px art turns to
 * speckle at a few dozen pixels. Reds/sages mirror radarBlipHostile / mapPlayerMarkEdge.
 */
{
  const pal = {
    o: rgba(C.borderDark), R: rgba('#4e5245'), g: rgba('#142018'), C: rgba('#3c4a38'),
    S: rgba('#7c9a6e'), r: rgba('#c42412'),
  };
  const rows = [
    '..oooooo..',
    '.oRRRRRRo.',
    'oRgggCgSRo',
    'oRgggCSSRo',
    'oRgggCSgRo',
    'oRCCCSCCRo',
    'oRgggCggRo',
    'oRgrgCggRo',
    '.oRRRRRRo.',
    '..oooooo..',
  ];
  write('hud/map/radar-badge.png', 10, 10, (x, y) => pal[rows[y][x]] || null);
}

/*
 * ═══ World-space chrome (WorldTooltipSystem) ═══
 * The prompt/warning bubble, its tail and its key cap, at one texel per *bubble pixel*
 * (`uiSizedWorldText().pixel`). Nine-sliced, so they are drawn once and only stretched along flat
 * runs. Outside in: a bgBlack ring with its corners stepped, a metal rim lit along the top and left,
 * a recess line, then the face with its own shaded top row. The colours mirror UI_THEME
 * (bgBlack, metalLight/metalShade, buttonRecess, panelDark/panelDarkShade; the warn set redBright,
 * dangerFrame, dangerBg; the cap buttonFrameHover/buttonHover/metalShade).
 */
{
  const plate = (lit, shade, face, faceShade) => ({
    O: rgba('#070804'), L: rgba(lit), S: rgba(shade), R: rgba('#12140e'), d: rgba(faceShade), F: rgba(face),
  });
  // 9×9, nine-slice insets 4 on every side: the corner keeps the whole chrome plus the face's shade.
  const bubble = [
    '..OOOOO..',
    '.OLLLLLO.',
    'OLRRRRRSO',
    'OLRdddRSO',
    'OLRFFFRSO',
    'OLRFFFRSO',
    'OLRRRRRSO',
    '.OSSSSSO.',
    '..OOOOO..',
  ];
  // 8×4, centred under the box with its first row laid over the box's bottom ring, so the rim runs
  // on into the tail instead of the tail hanging a pixel below it.
  const tail = ['OSSSSSSO', '.OSSSSO.', '..OSSO..', '...OO...'];
  const grid = (name, rows, pal) => write(name, rows[0].length, rows.length, (x, y) => pal[rows[y][x]] || null);
  const normal = plate('#6a6d5a', '#33352b', '#1a201a', '#141914');
  const warn = plate('#966562', '#4a3532', '#3e332c', '#4a3532');
  grid('prompts/bubble.png', bubble, normal);
  grid('prompts/bubble-warn.png', bubble, warn);
  grid('prompts/tail.png', tail, normal);
  grid('prompts/tail-warn.png', tail, warn);
  // 5×5, insets 2: the menu keycap at bubble scale.
  grid('prompts/keycap.png', ['.OOO.', 'OHHHO', 'OHFSO', 'OSSSO', '.OOO.'], {
    O: rgba('#070804'), H: rgba('#80846d'), F: rgba('#3c4233'), S: rgba('#33352b'),
  });
}
