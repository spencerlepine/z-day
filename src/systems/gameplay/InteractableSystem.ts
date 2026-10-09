/**
 * InteractableSystem — spawning, collision, and interaction for world objects.
 *
 * All interactables use a unified durability model:
 *  - INTACT → DAMAGED → DESTROYED
 *  - Player interactions respect `minState` (can't destroy, only damage)
 *  - Explosives ignore `minState` and can fully destroy
 *  - Only impacted objects are stored in gameStore; intact = default from map JSON
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Action, Input, InputMode } from '../../components/Input';
import { AABB } from '../../components/Physics';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { Direction, vectorFromDirection } from '../../entities/Direction';
import { Difficulty } from '../../entities/world/Difficulty';
import { DestroyedBehavior, INTERACTABLE_DEFS, InteractableDef, InteractAction, lootEntryRollsOn, MapInteractable } from '../../entities/world/InteractableRegistry';
import { type TransitionZone, transitionZoneOf } from '../../entities/world/MapTransition';
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';

/**
 * An item's display name for a "Requires X" message, falling back to the raw id. One helper
 * because three prompts say it — the two blocked-interaction warnings and the proximity hint.
 */
function itemName(itemId: string): string {
  return ITEM_REGISTRY[itemId]?.name ?? itemId;
}
import { PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { gameStore, type InventorySlot, MapObjectState } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { ContractEventType, emit } from '../../contract/Events';
import { showWarningPopup } from '../../ui/components/Popups';
import type { ParticleSystem } from '../feedback/ParticleSystem';
import { type AnchorProvider, tileObjectAnchor, type TooltipPrompt } from '../feedback/WorldTooltipSystem';
import { isNearPlayer, reportObjectCounts } from '../world/ObjectCulling';
import { ItemSystem } from './ItemSystem';
// Type-only: PlayerSystem imports this module, so a value import would close a cycle.
import type { PlayerSystem } from '../actors/PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { spriteAtlas } from '../render/SpriteAtlas';
import { createOutlineTexture, OUTLINE_COLOR, OUTLINE_COLOR_SECONDARY } from '../render/SpriteOutline';
import { simRandom } from '../../Rng';

/** The def's frames with the instance's `sprites` override applied. */
function spritesFor(def: InteractableDef, instance: MapInteractable): InteractableDef['sprites'] {
  return instance.sprites ? { ...def.sprites, ...instance.sprites } : def.sprites;
}

interface ActiveInteractable {
  mapId: string;
  instance: MapInteractable;
  sprite: Sprite;
  state: MapObjectState;
}

/**
 * Default reach (px) for non-attack interactions such as unlocking a door. Exported so
 * other proximity interactions (taming a dog) share one definition of "in range" rather
 * than declaring a second radius that can drift from this one.
 */
export const INTERACT_RADIUS = TILE_SIZE * 1.5;

/**
 * Tighter reach (px) for objects flagged `narrowInteract`. These also require the
 * player to face the object, so signs and gates can't be triggered from beside them.
 */
const NARROW_INTERACT_RADIUS = TILE_SIZE * 1.2;

/** Durability fraction an object is reduced to when its minState is DAMAGED. */
const DAMAGED_DURABILITY_FRACTION = 0.5;

const INTERACT_BLOCKED_SOUND = '/sfx/ui/blocked.ogg';

/**
 * How far behind the player (px, measured along the facing axis) an object may sit and
 * still count as interactable. Hitboxes overlap slightly — standing a tile below a chest
 * leaves the player's head touching it — so a small tolerance keeps that case working
 * while a swing clearly aimed away from the object no longer opens it.
 */
const BEHIND_TOLERANCE = TILE_SIZE / 2;

/** The in-reach rim: the same white one-art-pixel outline as a tameable dog's (see SpriteOutline). */
const HIGHLIGHT_OUTLINE_COLOR = OUTLINE_COLOR;

/** The rim for a map transition — door, stair, ladder, hatch, mine portal: the secondary grey. */
const TRANSITION_OUTLINE_COLOR = OUTLINE_COLOR_SECONDARY;

/** zIndex fraction that sorts the highlight outline just behind its own object's sprite. */
const HIGHLIGHT_OUTLINE_DEPTH_BIAS = -0.25;

export class InteractableSystem {
  private active: ActiveInteractable[] = [];
  private worldContainer: Container;
  /**
   * The depth-sorted layer entities draw into (`entityLayer` in `index.ts`), or null.
   * An interactable with a depth baseline goes here instead of `worldContainer` so it
   * y-sorts against the player exactly as a wall tile does — see `depthBaseline`.
   */
  private sortedContainer: Container | null;
  private input: Input;
  private soundSystem: SoundSystem;
  private itemSystem: ItemSystem;
  private particleSystem: ParticleSystem | null = null;
  private cachedColliders: AABB[] = [];
  /** The members of `cachedColliders` a bullet passes through (fences, bushes). Same objects. */
  private bulletPenetrable = new Set<AABB>();
  private cachedDoors: TransitionZone[] = [];
  /** The tile boxes of every door, hatch, stair and ladder with a `destination`: solid to every actor but the player. */
  private cachedActorBlockers: AABB[] = [];
  /**
   * The chunk's `invisible` instances (area exits). Held apart from `active` because they are not
   * objects: they have no sprite, so nothing that walks `active` — culling, reach, highlight, blast
   * damage — may ever see one. `rebuildCaches` is their only reader.
   */
  private invisible: MapInteractable[] = [];
  private dirty = true;
  private debugGraphics: Graphics | null = null;
  private textureCache = new Map<string, Texture>();
  private getFacing: (() => Direction) | null = null;
  private playerSystem: PlayerSystem | null = null;
  private onDialog: ((pages: string[]) => void) | null = null;
  private onOpenChest: ((mapId: string, chestId: string, def: InteractableDef) => void) | null = null;
  /** The loaded map's tier, for `lootEntryRollsOn`. */
  private difficulty = Difficulty.SAFE;
  /** Tracks keyed interactables already auto-processed this proximity visit. */
  private autoInteracted = new Set<string>();
  /**
   * The one outline sprite, behind whichever object `updateHighlight` picks — only the nearest is
   * ever highlighted. Its texture follows that object's drawn frame, each frame traced once.
   */
  private highlightOutline = new Sprite(Texture.EMPTY);
  /** Per rim colour, then per frame, its outline silhouette — or null where the pixels couldn't be read. */
  private highlightOutlineCache = new Map<number, WeakMap<Texture, Texture | null>>();

  constructor(
    worldContainer: Container,
    input: Input,
    soundSystem: SoundSystem,
    itemSystem: ItemSystem,
    sortedContainer?: Container,
  ) {
    this.worldContainer = worldContainer;
    this.sortedContainer = sortedContainer ?? null;
    this.input = input;
    this.soundSystem = soundSystem;
    this.itemSystem = itemSystem;
    this.debugGraphics = new Graphics();
    this.worldContainer.addChild(this.debugGraphics);
    debugRuntime.register(this.debugGraphics);
    debugRuntime.onChange(() => {
      if (this.dirty) this.rebuildCaches();
      else this.drawDebugColliders();
    });
  }

  /** Supplies the player's facing, needed to gate `narrowInteract` objects. */
  setFacingGetter(fn: () => Direction) {
    this.getFacing = fn;
  }

  /** Injected only to play the interact pose on a use-key interaction. */
  setPlayerSystem(system: PlayerSystem) {
    this.playerSystem = system;
  }

  setOnDialog(cb: (pages: string[]) => void) {
    this.onDialog = cb;
  }

  /** Hands a chest to whatever shows the looting overlay — see `openChest`. */
  setOnOpenChest(cb: (mapId: string, chestId: string, def: InteractableDef) => void) {
    this.onOpenChest = cb;
  }

  /**
   * The frame name drawn for a given state. The DAMAGED frame doubles as the DESTROYED one
   * for anything that persists as wreckage.
   *
   * It is also what the collider is resolved from, so a frame's `solid` and its pixels are
   * always the same frame's — an open crate could block a different footprint from a closed
   * one purely by authoring it, with no code here to change.
   */
  private frameFor(def: InteractableDef, instance: MapInteractable, state: MapObjectState): string {
    const sprites = spritesFor(def, instance);
    return state === MapObjectState.INTACT
      ? sprites[MapObjectState.INTACT]
      : sprites[MapObjectState.DAMAGED];
  }

  /**
   * Tile-local y of the object's ground line — the depth baseline — or null when it has
   * none. Derived from the collider exactly as `TilesetSystem.getDepthBaseline` derives a
   * tile's, so the one authored fact (where the art meets the ground) carries both
   * collision and depth and the two cannot disagree.
   *
   * No `solid` on the frame, or a box starting at y0, means nothing can stand in the cell in
   * front of the art (a door, a fence post) and there is nothing to sort against.
   *
   * With SEVERAL boxes the baseline is the lowest of the ones that leave space above them:
   * an L-shaped fence corner is a base strip plus a full-height rail, and the strip is
   * still where the art meets the ground for the part of the cell an entity can enter.
   */
  private depthBaseline(frameName: string): number | null {
    const boxes = spriteAtlas.getFrameCollider(frameName);
    if (!boxes) return null;

    let baseline: number | null = null;
    for (const box of boxes) {
      if (box.y <= 0) continue;
      const bottom = box.y + box.height;
      if (baseline === null || bottom > baseline) baseline = bottom;
    }
    return baseline;
  }

  /** Draws the debris burst of a smashed object. */
  setParticleSystem(particleSystem: ParticleSystem) {
    this.particleSystem = particleSystem;
  }

  /**
   * Centre of an interactable in world pixels. Placement is by tile, so this is derived
   * rather than stored.
   */
  private objectCenter(instance: MapInteractable): { x: number; y: number } {
    return {
      x: instance.x * TILE_SIZE + TILE_SIZE / 2,
      y: instance.y * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  /**
   * How close the player must be to interact with this object.
   *
   * Three tiers, and which one applies is a property of the definition, not the caller:
   * `narrowInteract` objects use the tightest radius (signs, gates — things you shouldn't
   * trigger from beside them), ATTACK objects use the player's own swing reach so punching a
   * crate matches punching an enemy, and everything else uses the default interact reach.
   */
  private interactRadius(def: InteractableDef): number {
    if (def.narrowInteract) return NARROW_INTERACT_RADIUS;
    if (def.interactAction === InteractAction.ATTACK) return PLAYER_STATS.attackRadius * TILE_SIZE;
    return INTERACT_RADIUS;
  }

  /**
   * Whether the player is close enough to this object to interact with it, and — for a
   * `narrowInteract` object — actually facing it.
   *
   * **The single definition of "in range" for interactables.** This test was previously
   * written out five times in this file (the attack-proximity check, the keyed auto-unlock
   * loop, the main interaction loop, the key-hint resolver, and the auto-equip resolver),
   * each re-deriving the radius tier and re-computing the facing dot product. Five copies of
   * a reach rule means the prompt the HUD shows and the action a key press performs could
   * disagree, which is exactly the bug class this removes.
   */
  private isInReach(instance: MapInteractable, def: InteractableDef): boolean {
    const center = this.objectCenter(instance);
    const dx = center.x - player.centerX;
    const dy = center.y - player.centerY;

    if (Math.sqrt(dx * dx + dy * dy) > this.interactRadius(def)) return false;

    if (this.getFacing) {
      // Signed distance along the facing axis: positive is ahead, negative is behind.
      const facing = vectorFromDirection(this.getFacing());
      const ahead = dx * facing.x + dy * facing.y;
      // `narrowInteract` objects must be strictly ahead; everything else only has to not
      // be squarely behind, so front and side approaches both still interact.
      if (def.narrowInteract ? ahead <= 0 : ahead < -BEHIND_TOLERANCE) return false;
    }
    return true;
  }

  /**
   * Every still-intact interactable currently within the player's reach, paired with its
   * definition. Callers add their own predicate (has a hint label, requires a tool, …)
   * rather than repeating the proximity test.
   */
  private *intactInReach(): Generator<{ entry: ActiveInteractable; def: InteractableDef }> {
    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (!def) continue;
      if (!this.isInReach(entry.instance, def)) continue;
      yield { entry, def };
    }
  }

  /**
   * Every chest in reach, **whatever state it is in** — the one place that departs from
   * `intactInReach`, and deliberately: an opened chest is still a chest, so it has to keep
   * answering the key, the tooltip and the swing-suppression test after its lid is off. That is
   * the whole behavioural difference a `chestSlots` def gets.
   */
  private *chestsInReach(): Generator<{ entry: ActiveInteractable; def: InteractableDef }> {
    for (const entry of this.active) {
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (!def?.chestSlots) continue;
      if (!this.isInReach(entry.instance, def)) continue;
      yield { entry, def };
    }
  }

  /**
   * Returns true if the player is within interact range of an ATTACK-action interactable.
   * DIALOG interactables count too — both consume the attack key press, so CombatSystem
   * must suppress a weapon swing next to either.
   */
  isPlayerNearAttackInteractable(): boolean {
    for (const { def } of this.intactInReach()) {
      if (def.interactAction === InteractAction.ATTACK || def.interactAction === InteractAction.DIALOG) return true;
    }
    // An opened chest still claims the attack key to re-open its overlay, so the swing has to
    // stay suppressed beside one — `intactInReach` above has already stopped seeing it.
    for (const { def } of this.chestsInReach()) {
      if (def.interactAction === InteractAction.ATTACK) return true;
    }
    return false;
  }

  /**
   * Instantiates a map's interactables, restoring each one's saved damage state.
   * Objects already destroyed-and-removed are skipped entirely.
   *
   * `cameFrom` is the map the player just walked in from: the door back to it is opened first,
   * so a door opened on one side is never found shut on the other. `difficulty` is the map's tier,
   * which gates the loot entries that declare a `minDifficulty`.
   */
  spawnForChunk(mapId: string, interactables: MapInteractable[], difficulty: Difficulty | undefined, cameFrom?: string | null) {
    this.clearAll();
    this.difficulty = difficulty ?? Difficulty.SAFE;
    const store = globalStore.getState();

    const doorBack = cameFrom ? interactables.find((it) => it.destination === cameFrom && it.arrival) : undefined;
    const doorBackDef = doorBack && INTERACTABLE_DEFS[doorBack.type];
    if (doorBack && doorBackDef?.removesColliderOnDamage && store.getMapObjectState(mapId, doorBack.id) === MapObjectState.INTACT) {
      const current = store.mapObjectDurabilities[mapId]?.[doorBack.id] ?? doorBackDef.durability;
      store.damageMapObject(mapId, doorBack.id, current - Math.floor(doorBackDef.durability * DAMAGED_DURABILITY_FRACTION), doorBackDef.durability);
    }

    for (const instance of interactables) {
      const def = INTERACTABLE_DEFS[instance.type];
      if (!def) continue;
      if (def.invisible) {
        this.invisible.push(instance);
        continue;
      }

      const objState = store.getMapObjectState(mapId, instance.id);

      if (objState === MapObjectState.DESTROYED && def.destroyedBehavior === DestroyedBehavior.REMOVE) continue;

      const spritePath = this.frameFor(def, instance, objState);

      const sprite = new Sprite(Texture.WHITE);
      sprite.width = TILE_SIZE * (def.tileWidth ?? 1);
      sprite.height = TILE_SIZE * def.tileHeight;
      sprite.tint = objState === MapObjectState.INTACT ? def.fallbackColor.intact : def.fallbackColor.damaged;
      sprite.x = instance.x * TILE_SIZE;
      sprite.y = instance.y * TILE_SIZE - (def.tileHeight - 1) * TILE_SIZE;

      // Same rule the wall tiles follow: an object that leaves standable space in its own
      // cell is y-sorted against the entities, not drawn unconditionally beneath them.
      const baseline = def.flat ? 0 : this.depthBaseline(spritePath);
      if (baseline !== null && this.sortedContainer) {
        sprite.zIndex = instance.y * TILE_SIZE + baseline;
        this.sortedContainer.addChild(sprite);
      } else {
        this.worldContainer.addChild(sprite);
      }
      this.loadSpriteTexture(spritePath, sprite);

      this.active.push({ mapId, instance, sprite, state: objState });
    }
  }

  /**
   * Every interactable on the map with its current state — the invisible area exits included, as
   * INTACT — for the AI contract's observation. Read-only.
   */
  *observed(): Generator<{ instance: MapInteractable; def: InteractableDef; state: MapObjectState }> {
    for (const entry of this.active) {
      yield { instance: entry.instance, def: INTERACTABLE_DEFS[entry.instance.type], state: entry.state };
    }
    for (const instance of this.invisible) {
      yield { instance, def: INTERACTABLE_DEFS[instance.type], state: MapObjectState.INTACT };
    }
  }

  clearAll() {
    for (const entry of this.active) {
      // The sprite's parent is worldContainer OR the sorted layer, depending on whether it
      // has a depth baseline, so detach it from whichever adopted it.
      entry.sprite.removeFromParent();
    }
    this.active = [];
    this.invisible = [];
    this.highlightOutline.removeFromParent();
    this.autoInteracted.clear();
    this.dirty = true;
    if (this.debugGraphics) this.debugGraphics.clear();
  }

  /**
   * Whether `box` — one of this frame's dynamic colliders — belongs to an object a bullet
   * passes through. Identity, not value: `CollisionWorld` merges these very objects.
   */
  isBulletPenetrable(box: AABB): boolean {
    return this.bulletPenetrable.has(box);
  }

  /** Solid boxes for currently-blocking objects; recomputed only when state changes. */
  getColliders(): AABB[] {
    if (!this.dirty) return this.cachedColliders;
    this.rebuildCaches();
    return this.cachedColliders;
  }

  /**
   * Every transition the player walks through — an opened door, a hatch, a stair, a ladder — as a
   * box over its whole drawn art, which no other actor may enter. Area exits are not in it: wandering actors leave
   * the map through those.
   */
  getActorBlockers(): AABB[] {
    if (!this.dirty) return this.cachedActorBlockers;
    this.rebuildCaches();
    return this.cachedActorBlockers;
  }

  /**
   * Culls off-screen sprites and handles interaction input against the nearest
   * eligible object. Returns after the first successful interaction so one key press
   * can't trigger two objects.
   */
  update(_dt: number) {
    const state = gameStore.getState();
    const playerCX = player.centerX;
    const playerCY = player.centerY;

    // Distance cull, measured from the player in world pixels. Deliberately not a
    // camera frustum test: the viewport scales with canvas size and zoom, and on a
    // large window it exceeds a whole room, so a frustum test culls nothing.
    const center = { x: playerCX, y: playerCY };
    let visibleCount = 0;
    for (const entry of this.active) {
      const def = INTERACTABLE_DEFS[entry.instance.type];
      // Measure from the object's centre so tall objects aren't culled early.
      const objCX = entry.instance.x * TILE_SIZE + (def.tileWidth ?? 1) * TILE_SIZE / 2;
      const objCY = entry.instance.y * TILE_SIZE - (def.tileHeight - 1) * TILE_SIZE / 2;
      const visible = isNearPlayer(objCX, objCY, center);
      entry.sprite.visible = visible;
      if (visible) visibleCount++;
    }
    reportObjectCounts('interactables', visibleCount, this.active.length);

    this.updateHighlight();

    // Mounted, attack fires the gun and use dismounts — neither may also open the door or chest
    // the gun happens to stand beside.
    if (this.input.getMode() === InputMode.MOUNTED) return;

    // Auto-unlock keyed CONSUME interactables on proximity. This loop can't use
    // `intactInReach`, because it needs the out-of-range case too — leaving range is what
    // re-arms the object for the next approach.
    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (def.interactAction !== InteractAction.CONSUME) continue;
      const requiresKey = entry.instance.requiresKey ?? def.requiresKey;
      if (!requiresKey) continue;

      if (!this.isInReach(entry.instance, def)) {
        // Player left range — allow re-trigger on next approach
        this.autoInteracted.delete(entry.instance.id);
        continue;
      }

      if (this.autoInteracted.has(entry.instance.id)) continue;
      this.autoInteracted.add(entry.instance.id);

      if (this.hasRequiredKey(requiresKey)) {
        debugRuntime.log(`[DEBUG] auto-unlock: ${entry.instance.type} (id:${entry.instance.id}) → player has ${requiresKey}`);
        this.damageToMinState(entry, def);
        return;
      } else {
        showWarningPopup(`Requires ${itemName(requiresKey)}`);
        this.soundSystem.play(INTERACT_BLOCKED_SOUND);
      }
    }

    // Unlocked doors open as soon as the player is in reach; the opened state is persisted like any other.
    for (const { entry, def } of this.intactInReach()) {
      if (def.interactAction !== InteractAction.AUTO_OPEN) continue;
      this.damageToMinState(entry, def);
      return;
    }

    // Chests first, and in their own loop: this one sees an already-opened chest, which the
    // generator below cannot. Handled ahead of it so an INTACT chest can't fall through to the
    // ordinary ATTACK branch and be smashed instead of opened.
    if (this.input.justPressed(Action.ATTACK)) {
      for (const { entry, def } of this.chestsInReach()) {
        if (def.interactAction !== InteractAction.ATTACK) continue;
        if (def.requiresInventory && !state.hasItem(def.requiresInventory)) {
          this.soundSystem.play(INTERACT_BLOCKED_SOUND);
          if (def.unableToInteractText) showWarningPopup(def.unableToInteractText);
          debugRuntime.log(`[DEBUG] chest blocked: ${entry.instance.type} (id:${entry.instance.id}) → requires ${def.requiresInventory}`);
          continue;
        }
        this.openChest(entry, def);
        return;
      }
    }

    for (const { entry, def } of this.intactInReach()) {
      if (!def.interactAction) continue;

      if (def.interactAction === InteractAction.ATTACK && this.input.justPressed(Action.ATTACK)) {
        if (def.requiresInventory && !state.hasItem(def.requiresInventory)) {
          this.soundSystem.play(INTERACT_BLOCKED_SOUND);
          if (def.unableToInteractText) {
            showWarningPopup(def.unableToInteractText);
          }
          debugRuntime.log(`[DEBUG] interact blocked: ${entry.instance.type} (id:${entry.instance.id}) → requires ${def.requiresInventory}`);
          continue;
        }
        this.damageToMinState(entry, def);
        return;
      } else if (def.interactAction === InteractAction.CONSUME && this.useActionTriggered()) {
        const requiresKey = entry.instance.requiresKey ?? def.requiresKey;
        if (requiresKey) {
          if (!this.hasRequiredKey(requiresKey)) {
            showWarningPopup(def.unableToInteractText ?? `Requires ${itemName(requiresKey)}`);
            this.soundSystem.play(INTERACT_BLOCKED_SOUND);
            continue;
          }
        }
        // Only the use-key branch poses; the ATTACK branch above is a punch, which keeps
        // its own attack animation.
        this.playerSystem?.playInteractAnimation();
        this.damageToMinState(entry, def);
        return;
      } else if (def.interactAction === InteractAction.DIALOG && this.input.justPressed(Action.ATTACK)) {
        const pages = entry.instance.dialog?.pages ?? [];
        debugRuntime.log(`[DEBUG] interact: ${entry.instance.type} (id:${entry.instance.id}) → dialog opened`);
        this.onDialog?.(pages);
        return;
      }
    }
  }

  /**
   * Draws the white outline behind the nearest intact interactable in reach, and only that one —
   * the standard "this can be interacted with" telegraph. One sprite serves every object, so
   * walking from one crate straight to the next can't leave two outlined. Every map transition
   * (an instance with a `destination`) is outlined whatever its `highlight` or state, opened doors
   * included, so a new stair or ladder type needs no flag; any other definition without
   * `highlight` simply gets no outline.
   */
  private updateHighlight() {
    let nearest: { entry: ActiveInteractable; def: InteractableDef } | null = null;
    let nearestDist = Infinity;
    for (const entry of this.active) {
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (!def) continue;
      const isTransition = !!entry.instance.destination;
      if (!isTransition && !(def.highlight && entry.state === MapObjectState.INTACT)) continue;
      if (!this.isInReach(entry.instance, def)) continue;
      const candidate = { entry, def };
      const center = this.objectCenter(candidate.entry.instance);
      const dx = center.x - player.centerX;
      const dy = center.y - player.centerY;
      const dist = dx * dx + dy * dy;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = candidate;
      }
    }

    const sprite = nearest?.entry.sprite;
    const color = nearest?.entry.instance.destination ? TRANSITION_OUTLINE_COLOR : HIGHLIGHT_OUTLINE_COLOR;
    const outline = sprite ? this.outlineFor(sprite.texture, color) : null;
    if (!sprite || !outline) {
      this.highlightOutline.removeFromParent();
      return;
    }
    // Same parent as the object, just behind it: sorted by zIndex in the depth layer, by child
    // order in the world container. The world container gets sorted too once any entity in it
    // sets a zIndex, and a negative one there would drop the outline beneath the ground layer —
    // so outside the depth layer it stays 0 and keeps its place by child order.
    const zIndex = sprite.parent === this.sortedContainer ? sprite.zIndex + HIGHLIGHT_OUTLINE_DEPTH_BIAS : 0;
    if (this.highlightOutline.parent !== sprite.parent) {
      this.highlightOutline.removeFromParent();
      this.highlightOutline.zIndex = zIndex;
      sprite.parent!.addChildAt(this.highlightOutline, sprite.parent!.getChildIndex(sprite));
    }
    this.highlightOutline.texture = outline;
    this.highlightOutline.position.copyFrom(sprite.position);
    this.highlightOutline.width = sprite.width;
    this.highlightOutline.height = sprite.height;
    this.highlightOutline.zIndex = zIndex;
  }

  /** A frame's outline in `color`, traced on first sight; an object's cells are small, so this is cheap. */
  private outlineFor(texture: Texture, color: number): Texture | null {
    let cache = this.highlightOutlineCache.get(color);
    if (!cache) {
      cache = new WeakMap();
      this.highlightOutlineCache.set(color, cache);
    }
    if (!cache.has(texture)) {
      const { width, height } = texture.frame;
      cache.set(texture, createOutlineTexture(texture, color, 1 / Math.max(width, height, 1)));
    }
    return cache.get(texture)!;
  }

  /**
   * Whether the use key should drive an interaction this frame. Loot always wins: a
   * press with items underfoot goes to the pickup, and while a hold is sweeping up a
   * pile interactions stay suppressed. Once that hold runs the ground dry, ItemSystem
   * emits a one-shot `useKeyFreed` pulse which counts as a fresh press here, so the
   * player can loot a corpse and walk through the door in one continuous hold.
   */
  private useActionTriggered(): boolean {
    if (this.itemSystem.useKeyFreed) return true;
    if (!this.input.justPressed(Action.CONSUME)) return false;
    return !this.itemSystem.pickupHoldActive && !this.itemSystem.hasLootInRange();
  }


  /**
   * Opens a chest, prying its lid on the first visit and rolling its contents into the save the
   * same moment.
   *
   * **The roll happens here and nowhere else, and only when the chest has no record yet.** That is
   * what makes it unrepeatable: the store's absence-means-unrolled rule (see `chestContents`) plus
   * this one call site means a chest the player emptied stays empty, because it now *has* a record.
   * Rolling on open rather than on the lid coming off also keeps the loot out of the physics
   * entirely — nothing is ever on the floor to walk away from.
   */
  private openChest(entry: ActiveInteractable, def: InteractableDef) {
    const store = globalStore.getState();
    // The pry, sprite swap and interact sound are the ordinary damage path; `applyStateChange`
    // knows not to spawn ground drops for a chest. A chest already open is left alone.
    if (entry.state === MapObjectState.INTACT) this.damageToMinState(entry, def);

    if (!store.getChestContents(entry.mapId, entry.instance.id)) {
      store.initChestContents(entry.mapId, entry.instance.id, this.rollChestContents(def));
    }
    debugRuntime.log(`[DEBUG] interact: ${entry.instance.type} (id:${entry.instance.id}) → chest opened`);
    emit(ContractEventType.CHEST_OPENED, { chest_id: entry.instance.id });
    this.onOpenChest?.(entry.mapId, entry.instance.id, def);
  }

  /**
   * Rolls a chest's `lootTable` into a starting grid. Each entry is an independent roll, exactly as
   * the ground-drop path rolled them, so a chest's odds are unchanged by being lootable in place.
   * One entry per slot, in table order — the grid is positional from the first moment.
   */
  private rollChestContents(def: InteractableDef): (InventorySlot | null)[] {
    const contents: (InventorySlot | null)[] = [];
    for (const loot of def.lootTable ?? []) {
      if (!lootEntryRollsOn(loot, this.difficulty) || simRandom() >= loot.chance) continue;
      const quantity = Math.floor(simRandom() * (loot.maxQuantity - loot.minQuantity + 1)) + loot.minQuantity;
      contents.push({ itemId: loot.itemId, quantity });
    }
    return contents;
  }

  /**
   * Applies exactly enough damage to take an object to the furthest state player
   * interaction is allowed to reach — one press opens a door or smashes a crate
   * rather than requiring repeated hits.
   */
  private damageToMinState(entry: ActiveInteractable, def: InteractableDef) {
    const store = globalStore.getState();
    const targetDurability = def.minState === MapObjectState.DAMAGED
      ? Math.floor(def.durability * DAMAGED_DURABILITY_FRACTION)
      : 0;
    const currentDurability = store.mapObjectDurabilities[entry.mapId]?.[entry.instance.id] ?? def.durability;
    const damage = currentDurability - targetDurability;
    if (damage <= 0) return;

    const newState = store.damageMapObject(entry.mapId, entry.instance.id, damage, def.durability);
    // Doors/gates open (collider removed); everything else is smashed apart.
    debugRuntime.log(`[DEBUG] interact: ${entry.instance.type} (id:${entry.instance.id}) → ${def.removesColliderOnDamage ? 'opened' : 'smashed'}`);
    // A lock opened by what it asks for. Every interaction that passed its key or tool check
    // arrives here, so this is where the contract hears of it.
    const unlockedBy = entry.instance.requiresKey ?? def.requiresKey ?? def.requiresInventory;
    if (def.removesColliderOnDamage && unlockedBy) {
      emit(ContractEventType.DOOR_UNLOCKED, { door_id: entry.instance.id, item_id: unlockedBy });
    }
    this.soundSystem.play(def.interactSound);
    this.applyStateChange(entry, def, newState);
  }

  /**
   * Damages every object in blast range with linear falloff from the center.
   * Unlike player interaction this ignores `minState`, so explosives can fully
   * destroy objects that punching only dents.
   */
  applyExplosionDamage(explosionX: number, explosionY: number, blastRadius: number, damage: number) {
    const store = globalStore.getState();
    for (const entry of this.active) {
      if (entry.state === MapObjectState.DESTROYED) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];

      const center = this.objectCenter(entry.instance);
      const dx = center.x - explosionX;
      const dy = center.y - explosionY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > blastRadius) continue;

      const falloff = 1 - (dist / blastRadius);
      const actualDamage = Math.round(damage * falloff);
      if (actualDamage <= 0) continue;

      const newState = store.damageMapObject(entry.mapId, entry.instance.id, actualDamage, def.durability);
      if (newState !== entry.state) {
        this.applyStateChange(entry, def, newState);
      }
    }
  }

  /**
   * Syncs sprite, collider cache, and loot to a new object state. Loot only drops on
   * the first transition out of INTACT, so an object can't be farmed repeatedly.
   */
  private applyStateChange(entry: ActiveInteractable, def: InteractableDef, newState: MapObjectState) {
    const prevState = entry.state;
    entry.state = newState;

    if (def.smashEffect && newState !== prevState) {
      const center = this.objectCenter(entry.instance);
      this.particleSystem?.emit(def.smashEffect, center.x, center.y);
    }

    if (newState === MapObjectState.DESTROYED) {
      if (def.destroyedBehavior === DestroyedBehavior.REMOVE) {
        entry.sprite.removeFromParent();
      } else {
        this.loadSpriteTexture(spritesFor(def, entry.instance)[MapObjectState.DAMAGED], entry.sprite);
      }
      this.dirty = true;
    } else if (newState === MapObjectState.DAMAGED) {
      this.loadSpriteTexture(spritesFor(def, entry.instance)[MapObjectState.DAMAGED], entry.sprite);
      if (def.removesColliderOnDamage) this.dirty = true;
    }

    // A chest keeps its loot *inside* it — rolled lazily into the save on first open, by
    // `openChest`. So there is no ground drop here for one, whether the lid was pried or an
    // explosion took it off: the overlay is the only way its contents come out.
    if (prevState === MapObjectState.INTACT && newState !== MapObjectState.INTACT
        && def.lootTable && !def.chestSlots) {
      const center = this.objectCenter(entry.instance);
      for (const loot of def.lootTable) {
        if (lootEntryRollsOn(loot, this.difficulty) && simRandom() < loot.chance) {
          const qty = Math.floor(simRandom() * (loot.maxQuantity - loot.minQuantity + 1)) + loot.minQuantity;
          this.itemSystem.spawnDrop(loot.itemId, qty, center.x, center.y);
        }
      }
    }
  }

  /**
   * The prompt for the closest interactable in range, or null. Carries its own anchor so
   * the tooltip sits over the object it is talking about rather than over the player.
   *
   * A missing required tool turns the prompt into a keyless statement of what's needed
   * ("Requires Crowbar") instead of the press hint — advertising a press that would only
   * play the blocked sound is worse than saying why.
   */
  getPlayerProximityHint(): TooltipPrompt | null {
    const state = gameStore.getState();

    for (const { entry, def } of this.intactInReach()) {
      if (!def.interactAction || !def.hintLabel) continue;
      const anchor = this.tooltipAnchor(entry, def);
      if (def.requiresInventory && !state.hasItem(def.requiresInventory)) {
        return { action: null, label: `Requires ${itemName(def.requiresInventory)}`, anchor };
      }
      // The same statement for a keyed door, so a locked vault names the key it wants instead of
      // advertising a press that would only play the blocked sound. Resolved through the one
      // predicate, so the hint can't offer a press the interact would refuse.
      const requiresKey = entry.instance.requiresKey ?? def.requiresKey;
      if (requiresKey && !this.hasRequiredKey(requiresKey)) {
        return { action: null, label: `Requires ${itemName(requiresKey)}`, anchor };
      }
      const action = def.interactAction === InteractAction.CONSUME ? Action.CONSUME : Action.ATTACK;
      return { action, label: def.hintLabel, anchor };
    }

    // An opened chest, which the generator above no longer sees. Its own label, because "to pry
    // open" stops being true the moment the lid is off.
    for (const { entry, def } of this.chestsInReach()) {
      if (entry.state === MapObjectState.INTACT || !def.hintLabel) continue;
      return {
        action: Action.ATTACK,
        label: def.chestOpenHintLabel ?? def.hintLabel,
        anchor: this.tooltipAnchor(entry, def),
      };
    }
    return null;
  }

  /**
   * Whether the player holds the key an object demands — **the single resolution of
   * `requiresKey`**, so the auto-unlock, the interact press and the proximity hint can never
   * disagree about whether a door is open to you.
   */
  private hasRequiredKey(keyId: string): boolean {
    return gameStore.getState().hasItem(keyId);
  }

  /** Anchor over an object's top edge, for a tooltip that talks about it. */
  private tooltipAnchor(entry: ActiveInteractable, def: InteractableDef): AnchorProvider {
    const { x, y } = tileObjectAnchor(entry.instance.x, entry.instance.y, def.tileHeight);
    // Interactables are tile-placed and never move, so the point is resolved once here
    // rather than recomputed per frame.
    return () => ({ x, y });
  }

  /**
   * Opened doors that lead somewhere, as tile rectangles — the game loop walks these to trigger
   * transitions. Thresholds and area exits are in it from the moment they spawn.
   *
   * The same array comes back until the cache rebuilds (a spawn, a door opening, anything
   * destroyed), and a rebuild always allocates a fresh one — so a caller can watch for a
   * change by reference alone. The minimap HUD relies on that to re-scan its door markers.
   */
  getOpenedDoorsWithDestination(): TransitionZone[] {
    if (!this.dirty) return this.cachedDoors;
    this.rebuildCaches();
    return this.cachedDoors;
  }

  /** The pixel box of an instance's whole drawn art: its tile rectangle, raised to the def's `tileHeight`. */
  private artBoxOf(def: InteractableDef, instance: MapInteractable): AABB {
    const height = Math.max(instance.height ?? 1, def.tileHeight);
    return {
      x: instance.x * TILE_SIZE,
      y: (instance.y - (def.tileHeight - 1)) * TILE_SIZE,
      width: Math.max(instance.width ?? 1, def.tileWidth ?? 1) * TILE_SIZE,
      height: height * TILE_SIZE,
    };
  }

  private rebuildCaches() {
    this.cachedColliders = [];
    this.bulletPenetrable.clear();
    this.cachedDoors = [];
    this.cachedActorBlockers = [];
    for (const instance of this.invisible) {
      if (instance.destination) this.cachedDoors.push(transitionZoneOf(instance, instance.destination));
    }
    for (const entry of this.active) {
      const def = INTERACTABLE_DEFS[entry.instance.type];

      // A threshold is a transition the moment it spawns and never blocks — it has no opening to
      // wait for. Handled before the state tests below precisely so none of them apply to it.
      if (def.alwaysOpen) {
        if (entry.instance.destination) {
          this.cachedActorBlockers.push(this.artBoxOf(def, entry.instance));
          this.cachedDoors.push({ ...transitionZoneOf(entry.instance, entry.instance.destination), ...(def.triggerInset ? { inset: def.triggerInset } : {}) });
        }
        continue;
      }

      // Opened doors become walkable transition zones
      if (entry.state !== MapObjectState.INTACT && entry.instance.destination && def.removesColliderOnDamage) {
        this.cachedActorBlockers.push(this.artBoxOf(def, entry.instance));
        this.cachedDoors.push({ ...transitionZoneOf(entry.instance, entry.instance.destination), opened: true, ...(def.wallDoor ? { grace: true } : {}) });
      }

      // Skip collider if destroyed+removed
      if (entry.state === MapObjectState.DESTROYED && def.destroyedBehavior === DestroyedBehavior.REMOVE) continue;
      // Skip collider if damaged and def says to remove on damage
      if (entry.state !== MapObjectState.INTACT && def.removesColliderOnDamage) continue;

      // A frame's `solid` narrows the box for art that does not fill its cell (fence rails,
      // crates), and may be several boxes for an L-shaped one; a frame that declares none
      // blocks its whole tile.
      const originX = entry.instance.x * TILE_SIZE;
      const originY = entry.instance.y * TILE_SIZE;
      const firstBox = this.cachedColliders.length;
      const boxes = spriteAtlas.getFrameCollider(this.frameFor(def, entry.instance, entry.state));
      if (!boxes) {
        this.cachedColliders.push({ x: originX, y: originY, width: TILE_SIZE, height: TILE_SIZE });
      } else {
        for (const box of boxes) {
          this.cachedColliders.push({
            x: originX + box.x,
            y: originY + box.y,
            width: box.width,
            height: box.height,
          });
        }
      }
      if (def.bulletCanPenetrate) {
        for (let i = firstBox; i < this.cachedColliders.length; i++) this.bulletPenetrable.add(this.cachedColliders[i]);
      }
    }
    this.dirty = false;

    this.drawDebugColliders();
  }

  /**
   * Redraws the collider outlines from `cachedColliders`. Called on every cache rebuild
   * and on every debug toggle — the cache is only rebuilt when interactables change, so
   * without the toggle hook enabling the overlay mid-session would show nothing.
   */
  private drawDebugColliders() {
    if (!this.debugGraphics) return;
    this.debugGraphics.clear();
    this.debugGraphics.visible = debugRuntime.overlayEnabled;
    if (!debugRuntime.overlayEnabled) return;
    for (const c of this.cachedColliders) {
      this.debugGraphics.rect(c.x, c.y, c.width, c.height).stroke({ color: 0x00ffff, width: 1, alpha: 0.8 });
    }
  }

  private async loadSpriteTexture(frameName: string, sprite: Sprite) {
    const cached = this.textureCache.get(frameName);
    if (cached) {
      sprite.texture = cached;
      sprite.tint = 0xffffff;
      return;
    }
    const texture = await spriteAtlas.getTextureAsync(frameName);
    if (texture) {
      this.textureCache.set(frameName, texture);
      sprite.texture = texture;
      sprite.tint = 0xffffff;
    }
  }
}
