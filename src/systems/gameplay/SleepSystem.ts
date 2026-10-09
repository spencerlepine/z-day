/**
 * SleepSystem — beds and sleeping bags: walk up, press use, and the night passes.
 *
 * **Spots are found, not authored.** A map's beds are ordinary object tiles; on chunk load this
 * scans the layers for the top-left tile of any object named in `SLEEP_SPOT_OBJECTS`, so every
 * bed the generator already places is sleepable with no interactable and no map change. Placed
 * items declaring `_sleepSpot` (the sleeping bag) are read live from the store, so one rolled out
 * a moment ago counts at once.
 *
 * **Sleeping is a mount, like a gun's** (`MountedWeaponSystem`), on the attack key — use is build
 * mode's. A bed in reach owns that key the way an attack interactable does: the game loop offers
 * the press here before combat, and CombatSystem holds its swing while a bed is in reach. The
 * press stands the player on
 * the bed and fades to black through `TransitionSystem.fadeThrough`, which holds the whole game
 * loop. While the screen is covered the clock jumps to `WAKE_TIME_OF_DAY` (LightingSystem picks
 * up the store write) and health fills. Hunger is deliberately untouched — a night's sleep is
 * not a meal. Then the player is back where they stood when they lay down. Refused in combat
 * and in daylight (`isSleepTime`): the prompt and rim stay, and the press swaps the prompt for a
 * warning, so a bed still reads as a bed when it can't be used yet.
 *
 * The spot a press would take is rimmed in white — the gun's and the loot's outline, traced from
 * the object's whole image (see SpriteOutline) and drawn in `outlineLayer`, under every tile and
 * placed object, so only the rim shows.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { Action, Input, InputMode } from '../../components/Input';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { SleepRefusal } from '../../contract/Categories';
import { ContractEventType, emit } from '../../contract/Events';
import { PLAYER_FRAME_ANCHOR, PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import {
  isSleepTime,
  SLEEP_HOLD_MS,
  SLEEP_RANGE_PX,
  SLEEP_SOUND,
  SLEEP_SPOT_OBJECTS,
  WAKE_TIME_OF_DAY,
} from '../../entities/world/SleepRegistry';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { showWarningPopup } from '../../ui/components/Popups';
import type { EnemySystem } from '../actors/EnemySystem';
import type { PlayerSystem } from '../actors/PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
import type { AnchorProvider } from '../feedback/WorldTooltipSystem';
import { createOutlineTexture, OUTLINE_COLOR } from '../render/SpriteOutline';
import type { MapChunk } from '../world/MapSystem';
import { SheetObject, TilesetSystem } from '../world/TilesetSystem';
import { TransitionSystem } from '../world/TransitionSystem';

/** The `healed` source a night's sleep reports. */
const SLEEP_HEAL_SOURCE = 'sleep';

/** Same rim as the mountable gun's. */
const SLEEP_OUTLINE_COLOR = OUTLINE_COLOR;

/** One bed or bag: its sheet object, and its top-left corner in world pixels. */
interface SleepSpot {
  object: SheetObject;
  x: number;
  y: number;
}

export class SleepSystem {
  private input: Input;
  private tilesets: TilesetSystem;
  private soundSystem: SoundSystem;
  private transitionSystem: TransitionSystem;
  private playerSystem: PlayerSystem;
  private enemySystem: EnemySystem;
  /** The chunk's own beds, from its tiles. Placed bags are read from the store per query. */
  private mapSpots: SleepSpot[] = [];
  private outline = new Sprite(Texture.EMPTY);
  /** Per object image, its traced outline — or null where the pixels couldn't be read. */
  private outlineCache = new Map<Texture, Texture | null>();
  private sleeping = false;

  constructor(
    outlineLayer: Container,
    input: Input,
    tilesets: TilesetSystem,
    soundSystem: SoundSystem,
    transitionSystem: TransitionSystem,
    playerSystem: PlayerSystem,
    enemySystem: EnemySystem,
  ) {
    this.input = input;
    this.tilesets = tilesets;
    this.soundSystem = soundSystem;
    this.transitionSystem = transitionSystem;
    this.playerSystem = playerSystem;
    this.enemySystem = enemySystem;
    this.outline.visible = false;
    outlineLayer.addChild(this.outline);
  }

  /** Finds the chunk's beds. Called from the three chunk-load sites in `index.ts`. */
  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    for (const layer of chunk.layers) {
      for (let i = 0; i < layer.data.length; i++) {
        const object = this.tilesets.getObjectAtOrigin(layer.data[i]);
        if (!object || !SLEEP_SPOT_OBJECTS.has(object.name)) continue;
        this.mapSpots.push({
          object,
          x: (i % chunk.width) * TILE_SIZE,
          y: Math.floor(i / chunk.width) * TILE_SIZE,
        });
      }
    }
  }

  clearAll() {
    this.mapSpots = [];
    this.outline.visible = false;
  }

  /** True from lying down until the fade back in. */
  get isSleeping(): boolean {
    return this.sleeping;
  }

  /** Every bed and placed bag on the map, in tiles, for the AI contract's tile grid. Read-only. */
  getSpotRects(): { col: number; row: number; width: number; height: number }[] {
    return [...this.mapSpots, ...this.placedSpots()].map((spot) => ({
      col: spot.x / TILE_SIZE,
      row: spot.y / TILE_SIZE,
      width: spot.object.width,
      height: spot.object.height,
    }));
  }

  /** The spot a use press would take, for the prompt — refused or not (the press warns). */
  getSleepSpotInRange(): { anchor: AnchorProvider } | null {
    const spot = this.findSpot();
    if (!spot) return null;
    return { anchor: () => ({ x: spot.x + (spot.object.width * TILE_SIZE) / 2, y: spot.y + (spot.object.height * TILE_SIZE) * 0.4 }) };
  }

  /**
   * Sleeps in the spot in range on a fresh attack press — called from the game loop ahead of
   * combat, like barbwire cutting. Returns
   * whether it claimed the press — including a refusal (combat, daylight), which warns instead.
   */
  trySleep(): boolean {
    if (this.sleeping || !this.input.justPressed(Action.ATTACK)) return false;
    const spot = this.findSpot();
    if (!spot) return false;

    if (this.enemySystem.isInCombat()) {
      showWarningPopup("Can't sleep with enemies nearby.", { hideWhileInCombat: false });
      emit(ContractEventType.SLEEP_REFUSED, { reason: SleepRefusal.COMBAT });
      return true;
    }
    if (!isSleepTime(globalStore.getState().timeOfDay)) {
      showWarningPopup("Can't sleep until nightfall.");
      emit(ContractEventType.SLEEP_REFUSED, { reason: SleepRefusal.DAYTIME });
      return true;
    }

    void this.sleep(spot);
    return true;
  }

  /** Rims the spot a press would take, refused or not. Call every live-gameplay frame. */
  update() {
    const spot = this.input.getMode() === InputMode.GAMEPLAY ? this.findSpot() : null;
    const texture = spot ? this.tilesets.getObjectTexture(spot.object) : null;
    const outline = texture ? this.outlineFor(texture) : null;
    this.outline.visible = outline !== null;
    if (!spot || !outline) return;
    this.outline.texture = outline;
    this.outline.position.set(spot.x, spot.y);
    this.outline.width = spot.object.width * TILE_SIZE;
    this.outline.height = spot.object.height * TILE_SIZE;
  }

  /**
   * Lies down: feet on the middle of the bed, then the fade. Morning, full health and the
   * step back off all happen while the screen is black.
   */
  private async sleep(spot: SleepSpot) {
    this.sleeping = true;
    this.outline.visible = false;
    const standX = player.x;
    const standY = player.y;
    const centerX = spot.x + (spot.object.width * TILE_SIZE) / 2;
    const centerY = spot.y + (spot.object.height * TILE_SIZE) / 2;
    player.setPosition(
      centerX - PLAYER_FRAME_ANCHOR.x + PLAYER_STATS.hitboxOffsetX,
      centerY - PLAYER_FRAME_ANCHOR.y + PLAYER_STATS.hitboxOffsetY,
    );
    // The fade holds the loop, so the sprite is moved by hand to show the player on the bed.
    this.playerSystem.syncSprite();
    this.soundSystem.play(SLEEP_SOUND);
    debugRuntime.log(`[DEBUG] sleep: ${spot.object.name} at (${spot.x / TILE_SIZE},${spot.y / TILE_SIZE})`);
    emit(ContractEventType.SLEEP_STARTED, { bed_id: `${spot.object.name}@${spot.x / TILE_SIZE},${spot.y / TILE_SIZE}` });
    let restored = 0;

    await this.transitionSystem.fadeThrough(() => {
      const state = gameStore.getState();
      const before = state.health;
      state.modifyHealth(state.maxHealth);
      restored = gameStore.getState().health - before;
      if (restored > 0) emit(ContractEventType.HEALED, { amount: restored, source: SLEEP_HEAL_SOURCE });
      // Waking at morning from any later hour means the night's midnight was slept through.
      if (globalStore.getState().timeOfDay > WAKE_TIME_OF_DAY) state.recordDayPassed();
      globalStore.getState().setTimeOfDay(WAKE_TIME_OF_DAY);
      player.setPosition(standX, standY);
      this.playerSystem.syncSprite();
      debugRuntime.log('[DEBUG] sleep: woke at morning, health full');
    }, SLEEP_HOLD_MS);
    this.sleeping = false;
    emit(ContractEventType.SLEEP_ENDED, { hp_restored: restored });
  }

  /** The nearest spot within `SLEEP_RANGE_PX` of the player's centre, or null. */
  private findSpot(): SleepSpot | null {
    if (this.sleeping) return null;
    let best: SleepSpot | null = null;
    let bestDist = Infinity;
    for (const spot of [...this.mapSpots, ...this.placedSpots()]) {
      const right = spot.x + spot.object.width * TILE_SIZE;
      const bottom = spot.y + spot.object.height * TILE_SIZE;
      const dx = Math.max(spot.x - player.centerX, 0, player.centerX - right);
      const dy = Math.max(spot.y - player.centerY, 0, player.centerY - bottom);
      const dist = Math.hypot(dx, dy);
      if (dist <= SLEEP_RANGE_PX && dist < bestDist) {
        best = spot;
        bestDist = dist;
      }
    }
    return best;
  }

  /** Placed `_sleepSpot` items on the current map, laid out as their `_placedObject`. */
  private placedSpots(): SleepSpot[] {
    const spots: SleepSpot[] = [];
    for (const obj of globalStore.getState().getPlacedObjectsForMap(gameStore.getState().currentMap)) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      if (!meta?._sleepSpot || !meta._placedObject) continue;
      const object = this.tilesets.getObjectByName(meta._placedObject);
      if (object) spots.push({ object, x: obj.tileX * TILE_SIZE, y: obj.tileY * TILE_SIZE });
    }
    return spots;
  }

  /** An object image's outline, traced on first sight. */
  private outlineFor(texture: Texture): Texture | null {
    if (!this.outlineCache.has(texture)) {
      const { width, height } = texture.frame;
      this.outlineCache.set(texture, createOutlineTexture(texture, SLEEP_OUTLINE_COLOR, 1 / Math.max(width, height, 1)));
    }
    return this.outlineCache.get(texture)!;
  }
}
