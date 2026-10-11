/**
 * guide-slides.mjs — the six How to Play slides (`src/assets/sprites/ui/guide/*.png`), captured
 * from the real game.
 *
 * Usage:
 *   node guide-slides.mjs [--only movement,loot] [--compose-only] [url]
 *
 *   --only          capture just these slides (the rest are recomposed from their saved captures).
 *   --compose-only  skip the browser captures and rebuild the slides from `.dev/assets/guide/` —
 *                   for tuning a part's `focus` or a divider without re-staging anything.
 *   url             a record build (default http://localhost:4173/?record=1):
 *                   `npm run build:ai-training-dist`, then from the repo root
 *                   `npx vite preview --outDir tools/ai-player/game-build --port 4173`.
 *
 * Record mode (`?record=1`, see `src/RunMode.ts`) is what makes the scenes stageable: the game only
 * advances on the bridge's `tick(n)`, so a scene is set up through the `window.__*` hooks, stepped
 * to the exact frame wanted and held there for the screenshot. `Math.random` is replaced before the
 * page loads, so every run boots the same overworld (Hollis Old City's open field, `FIELD`) and plays out
 * the same way.
 *
 * Each part is one 1024×768 capture (zoom 4: one art pixel is 4 screen px, a HUD art pixel 2),
 * saved raw to `.dev/assets/guide/<slide>-<a|b>.png`. A slide is 384×288 — two pixels per art
 * pixel, sampled from every other screen pixel. A one-part slide is the capture's central 768×576;
 * a two-part slide takes each half from its own capture, cropped around that part's hand-picked
 * `focus` (the capture x of its subject, which lands in the middle of the half). The divider is a
 * stepped white line on the art grid, its tilt and offset fixed per slide below.
 *
 * Nothing in a slide may read as words or key letters (they are DOM overlays in GuideScreenUI, so
 * they follow the input device and can be localized): every HUD element is hidden except text-free
 * art a scene asks for, and the Pixi tooltip layer, boss name, damage numbers and the map's labels
 * are switched off.
 *
 * Headless shell + SwiftShader, so it runs on a host with no GPU and no display.
 */
import puppeteer from 'puppeteer';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const REPO = resolve(import.meta.dirname, '..', '..');
const RAW_DIR = join(REPO, '.dev', 'assets', 'guide');
const OUT_DIR = join(REPO, 'src', 'assets', 'sprites', 'ui', 'guide');
mkdirSync(RAW_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const ONLY = flag('--only')?.split(',') ?? null;
const COMPOSE_ONLY = argv.includes('--compose-only');
const URL = argv.find((a) => a.startsWith('http')) || 'http://localhost:4173/?record=1';

const CAPTURE = { w: 1024, h: 768 };
/** Screen px per slide px. */
const SAMPLE = 2;
const SLIDE = { w: 384, h: 288 };
/** The capture rows a slide covers: the central 576. */
const CROP_Y = (CAPTURE.h - SLIDE.h * SAMPLE) / 2;
/** One art pixel in the slide; the divider steps on this grid. */
const ART = 2;
/** The `Math.random` stream's seed. A new game's start map is drawn from it; this one lands on `FIELD_MAP`. */
const RANDOM_SEED = 2;
/** The open field the world scenes are staged in, in tiles. */
const FIELD_MAP = '016_overworld';
const FIELD = { x: 80, y: 65 };
const TILE = 16;
/** Screen px per world px at this capture size. */
const ZOOM = 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------
// Scenes. Each runs in a fresh game with the player on the field, gets `{ page, tick, at }`, and
// returns once the frame to capture is on screen. `at(dx, dy)` is the world position `dx`,`dy`
// tiles from the field's centre, which is where the player starts.
// ---------------------------------------------------------------------------------------------

/** Hides an enemy's floating number and the boss's name, which are Pixi text. */
const muteWorldText = (page) => page.evaluate(() => {
  window.__enemySystem.damageNumbers.spawnOnEnemy = () => {};
  for (const e of window.__enemySystem.getEnemies()) if (e.nameLabel) e.nameLabel.alpha = 0;
});

const spawnEnemy = (page, type, p, state) => page.evaluate((type, p, state) => {
  const es = window.__enemySystem;
  const e = es.createEnemy(type, p.x, p.y, true);
  es.transition(e, state);
  return es.getEnemies().indexOf(e);
}, type, p, state);

/**
 * Shows only the given text-free HUD pieces, each moved so its box's `left`/`top` (screen px) land
 * at the given spot — into the half its scene is in. Their number and count labels stay hidden.
 */
const showHud = (page, placements, hideCss = '') => page.evaluate((placements, hideCss) => {
  const st = document.createElement('style');
  const sels = placements.map((p) => p.sel).join(',');
  st.textContent = `#ui-safe-area { display: block !important; }
    #ui-safe-area > *:not(${sels}) { display: none !important; }
    .slot-cell__key, .slot-cell__qty, .ui-stat-meter__value, .ui-heal-popup { display: none !important; }
    ${hideCss}`;
  document.head.append(st);
  for (const p of placements) {
    const el = document.querySelector(p.sel);
    const r = el.getBoundingClientRect();
    el.style.translate = `${p.left - r.left}px ${p.top - r.top}px`;
  }
}, placements, hideCss);

const SCENES = {
  async walk({ tick }) {
    await tick(60);
    await tick(26, { dpad: 'right', pressed: [] });
  },

  async roll({ tick }) {
    await tick(60);
    await tick(8, { dpad: 'right', pressed: [] });
    // A roll is a double tap of B with a direction held.
    await tick(3, { dpad: 'right', pressed: ['B'] });
    await tick(3, { dpad: 'right', pressed: [] });
    await tick(3, { dpad: 'right', pressed: ['B'] });
    await tick(8, { dpad: 'right', pressed: [] });
  },

  async loot({ page, tick, at }) {
    const crate = at(1, -1);
    await page.evaluate((crate) => {
      const it = window.__throwableSystem.interactableSystem;
      const ch = window.__itemSystem.mapSystem.getChunk(window.__gameStore.getState().currentMap);
      it.spawnForChunk(ch.id, [...ch.interactables, { id: 'guide_crate', type: 'wooden_crate', x: crate.x / 16, y: crate.y / 16 }], ch.difficulty);
    }, crate);
    await tick(30);
    await page.evaluate((crate) => {
      window.__throwableSystem.interactableSystem.applyExplosionDamage(crate.x + 8, crate.y + 8, 8, 9999);
      // The crate's own roll can come up empty; these make sure there is a spread to pick from.
      const is_ = window.__itemSystem;
      is_.spawnGroundItem('beans', 1, crate.x - 10, crate.y + 20);
      is_.spawnGroundItem('bandage', 1, crate.x + 14, crate.y + 14);
      is_.spawnGroundItem('chocolate', 1, crate.x + 2, crate.y + 30);
      for (const g of is_.getGroundItems()) g.lifetime = 1e9;
    }, crate);
    await tick(40);
  },

  async eat({ page, tick }) {
    await page.evaluate(() => {
      const s = window.__gameStore.getState();
      s.addToInventory('chocolate', 3);
      window.__gameStore.setState({ equippedSlots: ['chocolate', null, null, null, null], activeSlotIndex: 0 });
      s.modifyHealth(s.getPlayerMaxHealth() * 0.45 - s.health);
    });
    // Three slots under the player, the meters above them, all inside this part's half.
    await showHud(page, [
      { sel: '.stat-hud', left: CAPTURE.w / 2 - 150, top: CROP_Y + 24 },
      { sel: '#hud-slot-bar', left: CAPTURE.w / 2 - 136, top: CAPTURE.h - CROP_Y - 120 },
    ], '.hud-slot-row > :nth-child(n+4) { display: none !important; }');
    await tick(60);
    await tick(2, { dpad: 'none', pressed: ['X'] });
    await tick(10, { dpad: 'none', pressed: [] });
  },

  async chase({ page, tick, at }) {
    await tick(40);
    await spawnEnemy(page, 'walker-zombie', at(2.2, 0), 'chase');
    await page.evaluate(() => { for (const e of window.__enemySystem.getEnemies()) e.alertIconTimer = 1e9; });
    await muteWorldText(page);
    await tick(22, { dpad: 'left', pressed: [] });
  },

  async fire({ page, tick, at }) {
    await page.evaluate(() => {
      const s = window.__gameStore.getState();
      s.addToInventory('m4a4', 1);
      s.addToInventory('ammo556', 200);
      window.__gameStore.setState({ equippedSlots: ['m4a4', null, null, null, null], activeSlotIndex: 0 });
    });
    await tick(40);
    await spawnEnemy(page, 'walker-zombie', at(2.6, -0.3), 'idle');
    await page.evaluate(() => {
      const es = window.__enemySystem;
      for (const e of es.getEnemies()) e.health = e.maxHealth = 1e6;
      es.update = () => {};
    });
    await muteWorldText(page);
    await tick(4, { dpad: 'right', pressed: [] });
    await tick(1, { dpad: 'none', pressed: [] });
    // The rifle fires on the press; the tick after it holds the muzzle flash and the tracer.
    await tick(1, { dpad: 'none', pressed: ['A'] });
  },

  async map({ page, tick }) {
    // The discovery tracker writes its own grid back on its first reveal, so that goes first.
    await tick(30);
    await page.evaluate(async () => {
      const man = await (await fetch('/maps/world-minimap.json')).json();
      // The discovery hexagons, as `DiscoveryGrid` (MapDiscovery.ts) lays them out.
      const cellPx = 12 / man.tilesPerPixel, radius = cellPx / Math.sqrt(3);
      const cols = Math.ceil(man.imageWidth / cellPx), rows = Math.ceil(man.imageHeight / (1.5 * radius));
      const bits = new Uint8Array(Math.ceil((cols * rows) / 8));
      const centre = (c, r) => ({ x: (c + 0.5 + (r & 1) * 0.5) * cellPx, y: radius * (1 + 1.5 * r) });
      const reveal = (x, y) => {
        const r0 = Math.round((y / radius - 1) / 1.5);
        let best = null, bestD = Infinity;
        for (let r = r0 - 1; r <= r0 + 1; r++) {
          const c0 = Math.round(x / cellPx - 0.5 - (r & 1) * 0.5);
          for (let c = c0 - 1; c <= c0 + 1; c++) {
            const p = centre(c, r), d = (p.x - x) ** 2 + (p.y - y) ** 2;
            if (d < bestD && c >= 0 && r >= 0 && c < cols && r < rows) { bestD = d; best = r * cols + c; }
          }
        }
        if (best !== null) bits[best >> 3] |= 1 << (best & 7);
      };
      // From the conservatory gardens east into Hollis Old City and south to the warehouses: each
      // leg uncovers a corridor of hexagons, each stop the area and its pin.
      const trail = ['015_overworld', '016_overworld', '009_overworld'];
      const rect = (id) => man.rooms.find((r) => r.mapId === id).rect;
      const mid = (id) => { const r = rect(id); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
      for (let i = 0; i < trail.length; i++) {
        const r = rect(trail[i]);
        for (let y = r.y + 12; y < r.y + r.h - 12; y += 4) for (let x = r.x + 12; x < r.x + r.w - 12; x += 4) reveal(x, y);
        if (i === 0) continue;
        const a = mid(trail[i - 1]), b = mid(trail[i]);
        for (let t = 0; t <= 1; t += 0.01) {
          for (let w = -6; w <= 6; w += 3) reveal(a.x + (b.x - a.x) * t + w, a.y + (b.y - a.y) * t + w);
        }
      }
      let bin = '';
      for (const b of bits) bin += String.fromCharCode(b);
      const s = window.__gameStore.getState();
      s.setMapDiscovery({ worldId: man.worldId, cells: 'hex:' + btoa(bin) });
      for (const id of trail) s.markLocationVisited(id);
      // The plate, legend and town labels are words; GuideScreenUI draws the town names itself.
      const st = document.createElement('style');
      st.textContent = '.map-overlay__plate, .map-overlay__legend, .map-overlay__labels { visibility: hidden !important; }';
      document.head.append(st);
    });
    // MINUS opens the map; inside it, MINUS steps the zoom out and the d-pad pans.
    const tap = async (button) => { await tick(2, { dpad: 'none', pressed: [button] }); await tick(2, { dpad: 'none', pressed: [] }); };
    await tap('MINUS');
    await tick(10);
    // All the way out, then one step in: two screen px per map px, so the slide is one to one.
    for (let i = 0; i < 6; i++) await tap('MINUS');
    await tap('PLUS');
    await tick(MAP_PAN.left, { dpad: 'left', pressed: [] });
    await tick(MAP_PAN.down, { dpad: 'down', pressed: [] });
    await tick(20, { dpad: 'none', pressed: [] });
  },

  async boss({ page, tick, at }) {
    await page.evaluate(() => window.__gameStore.getState().markSceneComplete('sandGolemBossTaunt'));
    await tick(40);
    const b = at(1.6, -1);
    await page.evaluate((b) => {
      const es = window.__enemySystem;
      const e = es.createEnemy('sand-golem-boss', b.x, b.y, true);
      e.bossId = 'guide_sand_golem_boss';
      es.transition(e, 'idle');
    }, b);
    await muteWorldText(page);
    await tick(10);
    await page.evaluate(() => { window.__enemySystem.update = () => {}; });
    await page.evaluate((p, b) => {
      window.__throwableSystem.spawnGrenade(p.x + 8, p.y + 8, b.x + 16, b.y + 24,
        { attackStat: 50, _blastRadius: 2, _fuseTimer: 0.6, _throwRange: 5, _throwSpeed: 15, _sprite: 'grenade' });
    }, at(0, 0), b);
    await tick(44);
  },

  async bossLoot({ page, tick, at }) {
    await page.evaluate(() => window.__gameStore.getState().markSceneComplete('sandGolemBossTaunt'));
    await tick(40);
    const b = at(1.6, -1);
    const idx = await page.evaluate((b) => {
      const es = window.__enemySystem;
      const e = es.createEnemy('sand-golem-boss', b.x, b.y, true);
      e.bossId = 'guide_sand_golem_boss';
      es.transition(e, 'idle');
      return es.getEnemies().indexOf(e);
    }, b);
    await muteWorldText(page);
    await tick(5);
    await page.evaluate((idx, b) => {
      window.__enemySystem.damageEnemy(idx, 1e6, { source: 'm4a4' });
      const is_ = window.__itemSystem;
      is_.spawnDrop('medKit', 1, b.x + 4, b.y + 30);
      is_.spawnDrop('antidoteVial', 1, b.x + 30, b.y + 22);
      is_.spawnDrop('vinylRecord', 1, b.x + 20, b.y + 40);
      for (const g of is_.getGroundItems()) g.lifetime = 1e9;
    }, idx, b);
    await tick(90);
  },

  async turret({ page, tick, at }) {
    await mountAndFire(page, tick, at, 'mounted_humvee_olive_horizontal', 8);
  },

  async rockets({ page, tick, at }) {
    await mountAndFire(page, tick, at, 'mounted_rocket_pods', 7);
  },
};

/**
 * Ticks the map scene pans from the player (where it opens) to the middle of the trail: the map
 * pans 6 screen px a tick (`PAN_SPEED_PX`), 3 map px at this zoom.
 */
const MAP_PAN = { left: 40, down: 18 };

/** Places `type` on the field, mounts it, aims it right and holds fire for `fireTicks`. */
async function mountAndFire(page, tick, at, type, fireTicks) {
  await page.evaluate((p, type) => {
    const m = window.__mountedWeaponSystem;
    const ch = window.__itemSystem.mapSystem.getChunk(window.__gameStore.getState().currentMap);
    m.spawnForChunk({ ...ch, mountedWeapons: [{ id: 'guide_gun', type, x: p.x / 16, y: p.y / 16, facing: 'right' }] });
    m.mount(m.guns.find((g) => g.id === 'guide_gun'));
  }, at(0, 0), type);
  // The cursor is kept on screen, so it is placed only once the camera has glided onto the gun.
  await tick(90);
  await page.evaluate(() => {
    const m = window.__mountedWeaponSystem;
    m.cursorX = m.mounted.axisX + 4 * 16;
    m.cursorY = m.mounted.axisY;
  });
  await tick(60, { dpad: 'none', pressed: [] });
  await tick(fireTicks, { dpad: 'none', pressed: ['A'] });
}

/** A capture x `dx` tiles right of its centre: the player, unless the camera leads (a mounted gun). */
const fromCentre = (dx) => CAPTURE.w / 2 + dx * TILE * ZOOM;

/**
 * The slides. Each part names its scene and `focus`, the capture x put in the middle of its half.
 * `divider` is the white line between the halves: `tilt` in degrees off vertical, `offset` as a
 * fraction of the width off centre. All fixed here, so a rebuild matches.
 */
const SLIDES = [
  { id: 'movement', divider: { tilt: 4, offset: -0.02 }, parts: [
    { scene: 'walk', focus: fromCentre(0) },
    { scene: 'roll', focus: fromCentre(-0.5) },
  ] },
  { id: 'loot', divider: { tilt: -5, offset: 0.03 }, parts: [
    { scene: 'loot', focus: fromCentre(0.6) },
    { scene: 'eat', focus: fromCentre(0) },
  ] },
  { id: 'combat', divider: { tilt: 3, offset: 0.01 }, parts: [
    { scene: 'chase', focus: fromCentre(1) },
    { scene: 'fire', focus: fromCentre(1.4) },
  ] },
  { id: 'explore', parts: [{ scene: 'map' }] },
  { id: 'bosses', divider: { tilt: -3, offset: -0.03 }, parts: [
    { scene: 'boss', focus: fromCentre(1.3) },
    { scene: 'bossLoot', focus: fromCentre(2) },
  ] },
  { id: 'mounted-weapons', divider: { tilt: 6, offset: 0.02 }, parts: [
    { scene: 'turret', focus: fromCentre(-0.2) },
    { scene: 'rockets', focus: fromCentre(0.4) },
  ] },
];

// ---------------------------------------------------------------------------------------------

async function launch() {
  return puppeteer.launch({
    headless: 'shell',
    // SwiftShader stalls the page's main thread for whole seconds while it compiles shaders.
    protocolTimeout: 600000,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
}

const at = (dx, dy) => ({ x: (FIELD.x + dx) * TILE, y: (FIELD.y + dy) * TILE });

/** A fresh record-mode game on the field, lighting off, every HUD element and world tooltip hidden. */
async function bootGame(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: CAPTURE.w, height: CAPTURE.h });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((seed) => {
    // mulberry32, so the world seed, the start map and every cosmetic roll repeat run to run.
    let a = seed;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, RANDOM_SEED);
  await page.goto(URL, { waitUntil: 'load', timeout: 300000 });
  for (let i = 0; i < 600; i++) {
    if (await page.evaluate(() => !!window.__zdayAgent?.ready)) break;
    await sleep(500);
  }
  await page.evaluate(() => window.__zdayAgent.ready());
  if (!(await page.evaluate(() => typeof window.__zdayAgent.tick === 'function'))) {
    throw new Error(`${URL} is not a record build in record mode (no __zdayAgent.tick)`);
  }
  const tick = (n, frame) => page.evaluate((n, f) => {
    const agent = window.__zdayAgent;
    if (f) agent.setFrame(f);
    agent.tick(n, { render: true });
  }, n, frame ?? null);
  await tick(2);
  await page.evaluate((p) => {
    window.__lightingRuntime.setEnabled(false);
    window.__weather?.set?.('clear');
    const es = window.__enemySystem;
    const chunk = es.currentChunkRef;
    es.clearAll();
    es.currentChunkRef = chunk;
    const tooltips = window.__lighting.stage.children.find((c) => c.zIndex === 600);
    if (tooltips) tooltips.renderable = false;
    const st = document.createElement('style');
    st.textContent = '#ui-safe-area, .ui-location-card { display: none !important; }';
    document.head.append(st);
    window.__gameStore.getState().updatePosition(p);
  }, at(0, 0));
  const map = await page.evaluate(() => window.__gameStore.getState().currentMap);
  if (map !== FIELD_MAP) throw new Error(`the run started on ${map}, not ${FIELD_MAP}: pick a RANDOM_SEED that lands on it`);
  return { page, tick, errors };
}

async function capture(browser, scene, slideId, part) {
  const { page, tick, errors } = await bootGame(browser);
  await SCENES[scene]({ page, tick, at });
  const path = join(RAW_DIR, `${slideId}-${part}.png`);
  await page.screenshot({ path });
  if (errors.length) console.warn(`  ${scene}: page errors:\n    ${errors.join('\n    ')}`);
  await page.close();
  console.log(`  captured ${scene} → ${path}`);
}

/**
 * Crops, halves and joins a slide's captures in a blank page's canvas. Sampling one screen pixel
 * per slide pixel (no filtering) keeps the art grid exact.
 */
async function compose(browser, slide) {
  const page = await browser.newPage();
  const parts = slide.parts.map((part, i) => ({
    src: 'data:image/png;base64,' + readFileSync(join(RAW_DIR, `${slide.id}-${'ab'[i]}.png`)).toString('base64'),
    // Capture x of the slide's left edge for this part. A one-part slide is centred.
    left: part.focus === undefined
      ? (CAPTURE.w - SLIDE.w * SAMPLE) / 2
      : part.focus - (i === 0 ? 0.25 : 0.75) * SLIDE.w * SAMPLE,
  }));
  const png = await page.evaluate(async (parts, slideSize, sample, cropY, art, divider) => {
    const load = (src) => new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.src = src; });
    const pixels = [];
    for (const part of parts) {
      const img = await load(part.src);
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      pixels.push({ data: g.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height, left: Math.round(part.left / sample) * sample });
    }
    const out = new OffscreenCanvas(slideSize.w, slideSize.h);
    const og = out.getContext('2d');
    const data = og.createImageData(slideSize.w, slideSize.h);
    const tan = divider ? Math.tan((divider.tilt * Math.PI) / 180) : 0;
    const centre = divider ? slideSize.w / 2 + divider.offset * slideSize.w : 0;
    for (let y = 0; y < slideSize.h; y++) {
      // The boundary moves in whole art pixels, a step per art-pixel row.
      const rowY = Math.floor(y / art) * art + art / 2;
      const edge = divider ? Math.round((centre + (rowY - slideSize.h / 2) * tan) / art) * art : Infinity;
      for (let x = 0; x < slideSize.w; x++) {
        const o = (y * slideSize.w + x) * 4;
        if (divider && x >= edge - art && x < edge + art) {
          data.data[o] = data.data[o + 1] = data.data[o + 2] = data.data[o + 3] = 255;
          continue;
        }
        const src = pixels[x < edge ? 0 : 1];
        const sx = Math.min(Math.max(src.left + x * sample, 0), src.w - 1);
        const i = ((cropY + y * sample) * src.w + sx) * 4;
        data.data[o] = src.data[i]; data.data[o + 1] = src.data[i + 1]; data.data[o + 2] = src.data[i + 2]; data.data[o + 3] = 255;
      }
    }
    og.putImageData(data, 0, 0);
    const blob = await out.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }, parts, SLIDE, SAMPLE, CROP_Y, ART, slide.divider ?? null);
  const path = join(OUT_DIR, `${slide.id}.png`);
  writeFileSync(path, Buffer.from(png, 'base64'));
  await page.close();
  console.log(`slide ${slide.id} → ${path}`);
}

const browser = await launch();
try {
  for (const slide of SLIDES) {
    if (!COMPOSE_ONLY && (!ONLY || ONLY.includes(slide.id))) {
      for (let i = 0; i < slide.parts.length; i++) await capture(browser, slide.parts[i].scene, slide.id, 'ab'[i]);
    }
    await compose(browser, slide);
  }
} finally {
  await browser.close();
}
