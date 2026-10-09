/**
 * LightingSystem — the day/night grade, the vignette and the rain, as four blended quads.
 *
 * No GLSL and no render target: every effect is a sprite drawn with a `multiply` or `add` blend
 * over what is already on screen.
 *
 *   stage
 *   ├─ … worldContainer, entityLayer (the world)
 *   ├─ lightingWorld   (camera transform mirrored by hand, like entityLayer)
 *   │  ├─ ambientQuad    multiply, map-sized — per-tile hue: water cooler, paths lifted
 *   │  └─ interiorQuad   add,      map-sized — the warm glow inside buildings
 *   ├─ lightingScreen  (no transform)
 *   │  ├─ tintQuad       multiply, whole screen — the hour (and the rain's cool cast)
 *   │  ├─ vignetteQuad   multiply, whole screen
 *   │  └─ rainContainer  add,      pooled streaks
 *   └─ tooltipLayer    (prompts stay ungraded — they are HUD text)
 *
 * **The world-space pair must be a stage child, not a worldContainer child.** `entityLayer` is a
 * stage sibling of `worldContainer`, so a quad inside the world container would darken the ground
 * and leave the player and the enemies at full brightness. `syncTransform` mirrors the camera onto
 * it, the same trick `entityLayer` and `tooltipLayer` use.
 *
 * **Nothing is rebuilt as time passes.** Both map textures are one texel per tile and built once
 * per map (`LightMap.ts`); the clock only rewrites the tints and alphas — four property writes a
 * frame. The interior glow is white-on-black so its colour and strength are entirely its tint and
 * alpha, which is how an enclosed interior can be amber at night and invisible at noon.
 *
 * **An indoor map takes a different screen tint instead of the glow.** A room is interior on
 * every tile, so it gets the lamp-lit `indoorTint` as its multiply and the glow stays hidden.
 * Adding warm light back over the night's blue lifts the blacks and still reads cold — the
 * approved night mockup is the multiply, not the add.
 *
 * **Off means nothing constructed.** The toggle is `lightingRuntime` in `constants.ts`, and this
 * class has no setter of its own. While it is off there is no container, sprite or texture, and
 * every method returns at once; turning it on builds everything lazily and re-runs the last
 * `setMap`.
 *
 * **The weather is `weatherRuntime`** (`entities/world/Weather.ts`), read each frame; rain fades in
 * and out over `RAIN.fadeSeconds` and never shows indoors.
 *
 * **The clock is `dt`-driven.** `update` is called only from live gameplay and the death screen,
 * so pause, menus, cutscenes and transitions freeze it with no pause flag reaching this file.
 */
import { BufferImageSource, CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import { LIGHTING_LAYER_Z, TILE_SIZE, lightingRuntime } from '../../constants';
import {
  DAY_LENGTH_SECONDS,
  LIGHTING_CYCLE,
  RAIN,
  TIME_PERSIST_BUCKETS,
  VIGNETTE_INNER_RADIUS,
  VIGNETTE_TEXTURE_SIZE,
} from '../../entities/world/LightingConfig';
import { deriveLightMap, type LightMapSource } from '../../entities/world/LightMap';
import { Weather, weatherRuntime } from '../../entities/world/Weather';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { cosmeticRandom } from '../../Rng';

/** sRGB byte → linear 0..1. */
function toLinear(byte: number): number {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Linear 0..1 → sRGB 0..1. */
function toSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** A hex colour split into linear channels, done once at load so the frame never parses hex. */
function hexToLinear(hex: number): [number, number, number] {
  return [toLinear((hex >> 16) & 0xff), toLinear((hex >> 8) & 0xff), toLinear(hex & 0xff)];
}

/** Packs sRGB 0..1 channels into a 0xRRGGBB tint. */
function packRgb(r: number, g: number, b: number): number {
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return (byte(r) << 16) | (byte(g) << 8) | byte(b);
}

/** The day curve pre-converted to linear RGB. */
const CYCLE = LIGHTING_CYCLE.map((k) => ({
  t: k.t,
  screen: hexToLinear(k.screenTint),
  indoor: hexToLinear(k.indoorTint),
  interior: hexToLinear(k.interiorTint),
  interiorAlpha: k.interiorAlpha,
  vignette: k.vignette,
}));

const RAIN_TINT: readonly [number, number, number] = [
  ((RAIN.tint >> 16) & 0xff) / 255,
  ((RAIN.tint >> 8) & 0xff) / 255,
  (RAIN.tint & 0xff) / 255,
];

const wrap01 = (t: number) => t - Math.floor(t);
const between = (lo: number, hi: number) => lo + cosmeticRandom() * (hi - lo);

interface RainDrop {
  sprite: Sprite;
  speed: number;
}

/** The screen-space half — map-independent, so it survives every `clear()`. */
interface ScreenLayer {
  root: Container;
  tint: Sprite;
  vignette: Sprite;
  vignetteTexture: Texture;
  rain: Container;
  rainTexture: Texture;
  drops: RainDrop[];
}

/** The world-space half — rebuilt per map. */
interface WorldLayer {
  ambient: Sprite;
  interior: Sprite;
  ambientTexture: Texture;
  interiorTexture: Texture;
}

function bufferTexture(data: Uint8Array, width: number, height: number): Texture {
  return new Texture({
    source: new BufferImageSource({
      resource: data,
      width,
      height,
      // One texel per tile, so linear filtering is what turns it into a soft gradient.
      scaleMode: 'linear',
      addressMode: 'clamp-to-edge',
    }),
  });
}

function canvasTexture(canvas: HTMLCanvasElement): Texture {
  return new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: 'linear', addressMode: 'clamp-to-edge' }),
  });
}

/**
 * White in the middle falling to black at the corners. Drawn at full strength once; the
 * per-hour strength is the sprite's alpha, because a multiply sprite at alpha `a` scales the
 * screen by `1 - a·(1 - mask)` — so the corners land at exactly `1 - vignette`.
 */
function vignetteTexture(): Texture {
  const size = VIGNETTE_TEXTURE_SIZE;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = size / 2;
  const grd = g.createRadialGradient(r, r, r * VIGNETTE_INNER_RADIUS, r, r, r * Math.SQRT2);
  grd.addColorStop(0, 'rgb(255,255,255)');
  grd.addColorStop(0.55, 'rgb(190,190,190)');
  grd.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return canvasTexture(c);
}

/** One 2×12 streak, soft at both ends. Shared by every drop. */
function rainTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 12;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 12);
  grd.addColorStop(0, 'rgba(200,220,255,0)');
  grd.addColorStop(0.5, 'rgba(200,220,255,0.9)');
  grd.addColorStop(1, 'rgba(200,220,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 2, 12);
  return canvasTexture(c);
}

export class LightingSystem {
  private readonly stage: Container;
  private screenWidth: number;
  private screenHeight: number;

  /** Both null while lighting is off. */
  private worldRoot: Container | null = null;
  private screen: ScreenLayer | null = null;
  /** Null until a map is set, and while off. */
  private world: WorldLayer | null = null;

  /** Kept even while off, so turning lighting on can rebuild the current map. */
  private source: LightMapSource | null = null;
  private indoor = false;
  private scale: number;
  private camX = 0;
  private camY = 0;

  /** The live clock, 0..1 of a day. The store holds a bucketed copy — see `persistClock`. */
  private time: number;
  /** The last value this system wrote to (or read from) the store. */
  private persistedTime: number;

  /** 0..1 fade between clear and rain. */
  private rainAmount = 0;

  constructor(stage: Container, screenWidth: number, screenHeight: number, scale: number) {
    this.stage = stage;
    this.screenWidth = screenWidth;
    this.screenHeight = screenHeight;
    this.scale = scale;
    // Read once: rehydration is awaited before the title screen, so this is the saved hour.
    this.time = wrap01(globalStore.getState().timeOfDay);
    this.persistedTime = globalStore.getState().timeOfDay;

    lightingRuntime.onChange((on) => {
      if (on) {
        this.build();
        if (this.source) this.setMap(this.source);
        this.writeFrame();
      } else {
        this.destroyAll();
      }
    });
    if (lightingRuntime.enabled) this.build();
  }

  /** Rebuilds the two world quads for a map. Call wherever a chunk is populated. */
  setMap(src: LightMapSource): void {
    this.source = src;
    if (!lightingRuntime.enabled) return;
    this.clear();
    this.indoor = src.indoor;

    const map = deriveLightMap(src);
    const ambientTexture = bufferTexture(map.ambient, map.width, map.height);
    const interiorTexture = bufferTexture(map.interior, map.width, map.height);

    const ambient = new Sprite(ambientTexture);
    ambient.blendMode = 'multiply';
    const interior = new Sprite(interiorTexture);
    interior.blendMode = 'add';
    interior.visible = !src.indoor;
    for (const s of [ambient, interior]) {
      s.width = map.width * TILE_SIZE;
      s.height = map.height * TILE_SIZE;
      this.worldRoot!.addChild(s);
    }
    this.world = { ambient, interior, ambientTexture, interiorTexture };
    this.writeFrame();
  }

  /** Advances the clock and writes the frame's tints. Live gameplay only. */
  update(dt: number): void {
    if (!lightingRuntime.enabled) return;

    // A write from outside — a new game, an imported save — moves the clock to match.
    const stored = globalStore.getState().timeOfDay;
    if (stored !== this.persistedTime) {
      this.time = wrap01(stored);
      this.persistedTime = stored;
    }

    const next = this.time + dt / DAY_LENGTH_SECONDS;
    if (next >= 1) gameStore.getState().recordDayPassed();
    this.time = wrap01(next);
    this.persistClock();

    const target = weatherRuntime.weather === Weather.RAIN && !this.indoor ? 1 : 0;
    const step = dt / RAIN.fadeSeconds;
    this.rainAmount = target > this.rainAmount
      ? Math.min(target, this.rainAmount + step)
      : Math.max(target, this.rainAmount - step);

    this.writeFrame();
    if (this.rainAmount > 0) this.updateRain(dt);
  }

  /** From viewport.onScaleChange, beside playerSystem.setScale. */
  setScale(scale: number): void {
    this.scale = scale;
    this.worldRoot?.scale.set(scale);
  }

  /** From syncCameraTransform; pass worldContainer.x / .y. */
  syncTransform(x: number, y: number): void {
    this.camX = x;
    this.camY = y;
    if (this.worldRoot) {
      this.worldRoot.x = x;
      this.worldRoot.y = y;
    }
  }

  /** From the window resize handler: the screen quads are sized to the canvas. */
  resize(width: number, height: number): void {
    this.screenWidth = width;
    this.screenHeight = height;
    if (!this.screen) return;
    for (const s of [this.screen.tint, this.screen.vignette]) {
      s.width = width;
      s.height = height;
    }
  }

  /**
   * Tears down the map's display objects and textures. Called on transition teardown; `setMap`
   * rebuilds them. The screen-space quads and the rain pool are map-independent and stay.
   */
  clear(): void {
    if (!this.world) return;
    this.world.ambient.destroy();
    this.world.interior.destroy();
    this.world.ambientTexture.destroy(true);
    this.world.interiorTexture.destroy(true);
    this.world = null;
  }

  /** Writes the clock to the store only when it crosses a bucket boundary. */
  private persistClock(): void {
    const bucket = Math.floor(this.time * TIME_PERSIST_BUCKETS);
    if (bucket === Math.floor(this.persistedTime * TIME_PERSIST_BUCKETS)) return;
    this.persistedTime = this.time;
    globalStore.getState().setTimeOfDay(this.time);
  }

  /** The frame's tints and alphas, from the clock and the rain fade. */
  private writeFrame(): void {
    if (!this.screen) return;
    const t = this.time;
    let i = CYCLE.length - 1;
    for (let k = 0; k < CYCLE.length; k++) {
      if (CYCLE[k].t <= t) i = k;
      else break;
    }
    const a = CYCLE[i];
    const b = CYCLE[(i + 1) % CYCLE.length];
    const span = wrap01(b.t - a.t) || 1;
    const f = wrap01(t - a.t) / span;
    const mix = (x: number, y: number) => x + (y - x) * f;

    // The rain's cool cast multiplies over the hour, faded in with the streaks.
    const rain = this.rainAmount;
    const wet = (c: number) => 1 + (RAIN_TINT[c] - 1) * rain;
    const from = this.indoor ? a.indoor : a.screen;
    const to = this.indoor ? b.indoor : b.screen;
    this.screen.tint.tint = packRgb(
      toSrgb(mix(from[0], to[0])) * wet(0),
      toSrgb(mix(from[1], to[1])) * wet(1),
      toSrgb(mix(from[2], to[2])) * wet(2),
    );
    this.screen.vignette.alpha = mix(a.vignette, b.vignette);
    this.screen.rain.visible = rain > 0;
    this.screen.rain.alpha = rain;

    // On an indoor map the screen tint is already the lamp-lit colour — see `indoorTint`.
    if (this.world && !this.indoor) {
      this.world.interior.tint = packRgb(
        toSrgb(mix(a.interior[0], b.interior[0])),
        toSrgb(mix(a.interior[1], b.interior[1])),
        toSrgb(mix(a.interior[2], b.interior[2])),
      );
      this.world.interior.alpha = mix(a.interiorAlpha, b.interiorAlpha);
    }
  }

  private updateRain(dt: number): void {
    const { drops } = this.screen!;
    const w = this.screenWidth;
    const h = this.screenHeight;
    for (const d of drops) {
      const s = d.sprite;
      s.y += d.speed * dt;
      s.x += d.speed * RAIN.slant * dt;
      if (s.y > h) this.respawnDrop(d, w, -s.height);
    }
  }

  private respawnDrop(d: RainDrop, w: number, y: number): void {
    const s = d.sprite;
    // Slanted drops travel right as they fall, so the spawn band starts left of the screen.
    s.x = between(-RAIN.edgeMargin - this.screenHeight * RAIN.slant, w + RAIN.edgeMargin);
    s.y = y;
    d.speed = between(RAIN.minSpeed, RAIN.maxSpeed);
  }

  /** Constructs the containers, the screen quads and the rain pool. Idempotent. */
  private build(): void {
    if (this.screen) return;

    const worldRoot = new Container();
    worldRoot.zIndex = LIGHTING_LAYER_Z - 1;
    worldRoot.scale.set(this.scale);
    worldRoot.x = this.camX;
    worldRoot.y = this.camY;
    this.stage.addChild(worldRoot);
    this.worldRoot = worldRoot;

    const root = new Container();
    root.zIndex = LIGHTING_LAYER_Z;
    this.stage.addChild(root);

    const tint = new Sprite(Texture.WHITE);
    tint.blendMode = 'multiply';
    const vignetteTex = vignetteTexture();
    const vignette = new Sprite(vignetteTex);
    vignette.blendMode = 'multiply';
    for (const s of [tint, vignette]) {
      s.width = this.screenWidth;
      s.height = this.screenHeight;
      root.addChild(s);
    }

    // The pool is allocated here, once, and only ever recycled — never per frame.
    const rain = new Container();
    rain.visible = false;
    root.addChild(rain);
    const rainTex = rainTexture();
    const drops: RainDrop[] = [];
    for (let i = 0; i < RAIN.dropCount; i++) {
      const sprite = new Sprite(rainTex);
      sprite.blendMode = 'add';
      sprite.rotation = -RAIN.slant;
      sprite.scale.set(between(RAIN.minScaleX, RAIN.maxScaleX), between(RAIN.minScaleY, RAIN.maxScaleY));
      sprite.alpha = between(RAIN.minAlpha, RAIN.maxAlpha);
      rain.addChild(sprite);
      const drop = { sprite, speed: 0 };
      this.respawnDrop(drop, this.screenWidth, cosmeticRandom() * this.screenHeight);
      drops.push(drop);
    }

    this.screen = {
      root, tint, vignette, vignetteTexture: vignetteTex, rain, rainTexture: rainTex, drops,
    };
  }

  /** Destroys everything `build` and `setMap` made, leaving the stage as if lighting never ran. */
  private destroyAll(): void {
    this.clear();
    if (this.screen) {
      this.screen.root.destroy({ children: true });
      this.screen.vignetteTexture.destroy(true);
      this.screen.rainTexture.destroy(true);
      this.screen = null;
    }
    this.worldRoot?.destroy({ children: true });
    this.worldRoot = null;
    this.rainAmount = 0;
  }
}
