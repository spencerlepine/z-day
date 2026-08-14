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
import { Camera } from '../components/Camera';
import { Action, Input } from '../components/Input';
import { AABB } from '../components/Physics';
import { debugRuntime, TILE_SIZE } from '../constants';
import { Direction } from '../entities/Enemy';
import { DestroyedBehavior, INTERACTABLE_DEFS, InteractableDef, InteractAction, MapInteractable } from '../entities/InteractableRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore, MapObjectState } from '../state/gameStore';
import { showWarningPopup } from '../ui/HudSlotBar';
import { isNearPlayer, reportObjectCounts } from './ObjectCulling';
import { ItemSystem } from './ItemSystem';
// Type-only: PlayerSystem imports this module, so a value import would close a cycle.
import type { PlayerSystem } from './PlayerSystem';
import { SoundSystem } from './SoundSystem';
import { spriteAtlas } from './SpriteAtlas';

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

const INTERACT_BLOCKED_SOUND = '/sfx/manually-added/ui/action-blocked.wav';

export class InteractableSystem {
  private active: ActiveInteractable[] = [];
  private worldContainer: Container;
  private input: Input;
  private soundSystem: SoundSystem;
  private itemSystem: ItemSystem;
  private camera: Camera | null = null;
  private cachedColliders: AABB[] = [];
  private cachedDoors: { x: number; y: number; destination: string }[] = [];
  private dirty = true;
  private debugGraphics: Graphics | null = null;
  private textureCache = new Map<string, Texture>();
  private getFacing: (() => Direction) | null = null;
  private playerSystem: PlayerSystem | null = null;
  private onDialog: ((pages: string[], image?: string) => void) | null = null;
  /** Tracks keyed interactables already auto-processed this proximity visit. */
  private autoInteracted = new Set<string>();

  constructor(worldContainer: Container, input: Input, soundSystem: SoundSystem, itemSystem: ItemSystem) {
    this.worldContainer = worldContainer;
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

  setCamera(camera: Camera) {
    this.camera = camera;
  }

  /** Supplies the player's facing, needed to gate `narrowInteract` objects. */
  setFacingGetter(fn: () => Direction) {
    this.getFacing = fn;
  }

  /** Injected only to play the interact pose on a use-key interaction. */
  setPlayerSystem(system: PlayerSystem) {
    this.playerSystem = system;
  }

  setOnDialog(cb: (pages: string[], image?: string) => void) {
    this.onDialog = cb;
  }

  /** Returns true if the player is within interact range of an ATTACK-action interactable. */
  isPlayerNearAttackInteractable(): boolean {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (def.interactAction !== InteractAction.ATTACK && def.interactAction !== InteractAction.DIALOG) continue;

      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = entityCX - playerCX;
      const dy = entityCY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const radius = def.narrowInteract
        ? NARROW_INTERACT_RADIUS
        : def.interactAction === InteractAction.ATTACK
          ? PLAYER_STATS.attackRadius * TILE_SIZE
          : INTERACT_RADIUS;

      if (dist > radius) continue;

      if (def.narrowInteract && this.getFacing) {
        const facing = this.getFacing();
        const facingDx = facing === Direction.LEFT ? -1 : facing === Direction.RIGHT ? 1 : 0;
        const facingDy = facing === Direction.UP ? -1 : facing === Direction.DOWN ? 1 : 0;
        const dot = dx * facingDx + dy * facingDy;
        if (dot <= 0) continue;
      }

      return true;
    }
    return false;
  }

  /**
   * Instantiates a map's interactables, restoring each one's saved damage state.
   * Objects already destroyed-and-removed are skipped entirely.
   */
  spawnForChunk(mapId: string, interactables: MapInteractable[]) {
    this.clearAll();
    const store = gameStore.getState();

    for (const instance of interactables) {
      const def = INTERACTABLE_DEFS[instance.type];
      if (!def) continue;

      const objState = store.getMapObjectState(mapId, instance.id);

      if (objState === MapObjectState.DESTROYED && def.destroyedBehavior === DestroyedBehavior.REMOVE) continue;

      const spritePath = objState === MapObjectState.INTACT
        ? def.sprites[MapObjectState.INTACT]
        : def.sprites[MapObjectState.DAMAGED];

      const sprite = new Sprite(Texture.WHITE);
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE * def.tileHeight;
      sprite.tint = objState === MapObjectState.INTACT ? def.fallbackColor.intact : def.fallbackColor.damaged;
      sprite.x = instance.x * TILE_SIZE;
      sprite.y = instance.y * TILE_SIZE - (def.tileHeight - 1) * TILE_SIZE;
      this.worldContainer.addChild(sprite);
      this.loadSpriteTexture(spritePath, sprite);

      this.active.push({ mapId, instance, sprite, state: objState });
    }
  }

  clearAll() {
    for (const entry of this.active) {
      this.worldContainer.removeChild(entry.sprite);
    }
    this.active = [];
    this.autoInteracted.clear();
    this.dirty = true;
    if (this.debugGraphics) this.debugGraphics.clear();
  }

  /** Solid boxes for currently-blocking objects; recomputed only when state changes. */
  getColliders(): AABB[] {
    if (!this.dirty) return this.cachedColliders;
    this.rebuildCaches();
    return this.cachedColliders;
  }

  /**
   * Culls off-screen sprites and handles interaction input against the nearest
   * eligible object. Returns after the first successful interaction so one key press
   * can't trigger two objects.
   */
  update(_dt: number) {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    // Distance cull, measured from the player in world pixels. Deliberately not a
    // camera frustum test: the viewport scales with canvas size and zoom, and on a
    // large window it exceeds a whole room, so a frustum test culls nothing.
    const center = { x: playerCX, y: playerCY };
    let visibleCount = 0;
    for (const entry of this.active) {
      const def = INTERACTABLE_DEFS[entry.instance.type];
      // Measure from the object's centre so tall objects aren't culled early.
      const objCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const objCY = entry.instance.y * TILE_SIZE - (def.tileHeight - 1) * TILE_SIZE / 2;
      const visible = isNearPlayer(objCX, objCY, center);
      entry.sprite.visible = visible;
      if (visible) visibleCount++;
    }
    reportObjectCounts('interactables', visibleCount, this.active.length);

    // Auto-unlock keyed CONSUME interactables on proximity
    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (def.interactAction !== InteractAction.CONSUME) continue;
      const requiresKey = entry.instance.requiresKey ?? def.requiresKey;
      if (!requiresKey) continue;

      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = entityCX - playerCX;
      const dy = entityCY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const radius = def.narrowInteract ? NARROW_INTERACT_RADIUS : INTERACT_RADIUS;
      if (dist > radius) {
        // Player left range — allow re-trigger on next approach
        this.autoInteracted.delete(entry.instance.id);
        continue;
      }

      if (def.narrowInteract && this.getFacing) {
        const facing = this.getFacing();
        const facingDx = facing === Direction.LEFT ? -1 : facing === Direction.RIGHT ? 1 : 0;
        const facingDy = facing === Direction.UP ? -1 : facing === Direction.DOWN ? 1 : 0;
        const dot = dx * facingDx + dy * facingDy;
        if (dot <= 0) continue;
      }

      if (this.autoInteracted.has(entry.instance.id)) continue;
      this.autoInteracted.add(entry.instance.id);

      if (state.hasItem(requiresKey)) {
        debugRuntime.log(`[DEBUG] auto-unlock: ${entry.instance.type} (id:${entry.instance.id}) → player has ${requiresKey}`);
        this.damageToMinState(entry, def);
        return;
      } else {
        showWarningPopup('Requires key..');
        this.soundSystem.play(INTERACT_BLOCKED_SOUND);
      }
    }

    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;

      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (!def.interactAction) continue;

      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = entityCX - playerCX;
      const dy = entityCY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const radius = def.narrowInteract
        ? NARROW_INTERACT_RADIUS
        : def.interactAction === InteractAction.ATTACK
          ? PLAYER_STATS.attackRadius * TILE_SIZE
          : INTERACT_RADIUS;

      if (dist > radius) continue;

      if (def.narrowInteract && this.getFacing) {
        const facing = this.getFacing();
        const facingDx = facing === Direction.LEFT ? -1 : facing === Direction.RIGHT ? 1 : 0;
        const facingDy = facing === Direction.UP ? -1 : facing === Direction.DOWN ? 1 : 0;
        // Positive dot product means the object lies ahead of the player, not behind.
        const dot = dx * facingDx + dy * facingDy;
        if (dot <= 0) continue;
      }

      if (def.interactAction === InteractAction.ATTACK && this.input.justPressed(Action.ATTACK)) {
        if (def.requiresInventory && !this.hasRequiredItem(state, def)) {
          this.soundSystem.play(INTERACT_BLOCKED_SOUND);
          if (def.unableToInteractText) {
            showWarningPopup(def.unableToInteractText);
          }
          debugRuntime.log(`[DEBUG] interact blocked: ${entry.instance.type} (id:${entry.instance.id}) → requires ${def.requiresInventory}${def.requiresEquipped ? ' equipped' : ''}`);
          continue;
        }
        this.damageToMinState(entry, def);
        return;
      } else if (def.interactAction === InteractAction.CONSUME && this.useActionTriggered()) {
        const requiresKey = entry.instance.requiresKey ?? def.requiresKey;
        if (requiresKey) {
          if (!state.hasItem(requiresKey)) {
            showWarningPopup(def.unableToInteractText ?? '???');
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
        const image = entry.instance.dialog?.image;
        debugRuntime.log(`[DEBUG] interact: ${entry.instance.type} (id:${entry.instance.id}) → dialog opened`);
        this.onDialog?.(pages, image);
        return;
      }
    }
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

  private hasRequiredItem(state: ReturnType<typeof gameStore.getState>, def: InteractableDef): boolean {
    if (def.requiresEquipped) {
      return state.equippedSlots[state.activeSlotIndex] === def.requiresInventory;
    }
    return state.hasItem(def.requiresInventory!);
  }


  /**
   * Applies exactly enough damage to take an object to the furthest state player
   * interaction is allowed to reach — one press opens a door or smashes a crate
   * rather than requiring repeated hits.
   */
  private damageToMinState(entry: ActiveInteractable, def: InteractableDef) {
    const store = gameStore.getState();
    const targetDurability = def.minState === MapObjectState.DAMAGED
      ? Math.floor(def.durability * DAMAGED_DURABILITY_FRACTION)
      : 0;
    const currentDurability = store.mapObjectDurabilities[entry.mapId]?.[entry.instance.id] ?? def.durability;
    const damage = currentDurability - targetDurability;
    if (damage <= 0) return;

    const newState = store.damageMapObject(entry.mapId, entry.instance.id, damage, def.durability);
    // Doors/gates open (collider removed); everything else is smashed apart.
    debugRuntime.log(`[DEBUG] interact: ${entry.instance.type} (id:${entry.instance.id}) → ${def.removesColliderOnDamage ? 'opened' : 'smashed'}`);
    this.soundSystem.play(def.interactSound);
    this.applyStateChange(entry, def, newState);
  }

  /**
   * Damages every object in blast range with linear falloff from the center.
   * Unlike player interaction this ignores `minState`, so explosives can fully
   * destroy objects that punching only dents.
   */
  applyExplosionDamage(explosionX: number, explosionY: number, blastRadius: number, damage: number) {
    const store = gameStore.getState();
    for (const entry of this.active) {
      if (entry.state === MapObjectState.DESTROYED) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];

      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = entityCX - explosionX;
      const dy = entityCY - explosionY;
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

    if (newState === MapObjectState.DESTROYED) {
      if (def.destroyedBehavior === DestroyedBehavior.REMOVE) {
        this.worldContainer.removeChild(entry.sprite);
      } else {
        this.loadSpriteTexture(def.sprites[MapObjectState.DAMAGED], entry.sprite);
      }
      this.dirty = true;
    } else if (newState === MapObjectState.DAMAGED) {
      this.loadSpriteTexture(def.sprites[MapObjectState.DAMAGED], entry.sprite);
      if (def.removesColliderOnDamage) this.dirty = true;
    }

    if (prevState === MapObjectState.INTACT && newState !== MapObjectState.INTACT && def.lootTable) {
      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      for (const loot of def.lootTable) {
        if (Math.random() < loot.chance) {
          const qty = Math.floor(Math.random() * (loot.maxQuantity - loot.minQuantity + 1)) + loot.minQuantity;
          this.itemSystem.spawnDrop(loot.itemId, qty, entityCX, entityCY);
        }
      }
    }
  }

  /**
   * Returns the interact action type of the closest interactable in range, or null.
   * Used by the HUD to show contextual key hints.
   */
  getPlayerProximityHint(): { action: Action; label: string } | null {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (!def.interactAction || !def.hintLabel) continue;

      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = entityCX - playerCX;
      const dy = entityCY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const radius = def.narrowInteract
        ? NARROW_INTERACT_RADIUS
        : def.interactAction === InteractAction.ATTACK
          ? PLAYER_STATS.attackRadius * TILE_SIZE
          : INTERACT_RADIUS;

      if (dist > radius) continue;

      if (def.narrowInteract && this.getFacing) {
        const facing = this.getFacing();
        const facingDx = facing === Direction.LEFT ? -1 : facing === Direction.RIGHT ? 1 : 0;
        const facingDy = facing === Direction.UP ? -1 : facing === Direction.DOWN ? 1 : 0;
        const dot = dx * facingDx + dy * facingDy;
        if (dot <= 0) continue;
      }

      const action = def.interactAction === InteractAction.CONSUME ? Action.CONSUME : Action.ATTACK;
      return { action, label: def.hintLabel };
    }
    return null;
  }

  /**
   * If the player is near an interactable that requiresEquipped a tool AND the player
   * owns the tool but doesn't have it in the active slot, return that tool's itemId.
   */
  getAutoEquipRequirement(): string | null {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    for (const entry of this.active) {
      if (entry.state !== MapObjectState.INTACT) continue;
      const def = INTERACTABLE_DEFS[entry.instance.type];
      if (!def.requiresEquipped || !def.requiresInventory) continue;

      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      const dx = entityCX - playerCX;
      const dy = entityCY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const radius = def.narrowInteract
        ? NARROW_INTERACT_RADIUS
        : def.interactAction === InteractAction.ATTACK
          ? PLAYER_STATS.attackRadius * TILE_SIZE
          : INTERACT_RADIUS;

      if (dist > radius) continue;

      if (def.narrowInteract && this.getFacing) {
        const facing = this.getFacing();
        const facingDx = facing === Direction.LEFT ? -1 : facing === Direction.RIGHT ? 1 : 0;
        const facingDy = facing === Direction.UP ? -1 : facing === Direction.DOWN ? 1 : 0;
        const dot = dx * facingDx + dy * facingDy;
        if (dot <= 0) continue;
      }

      const requiredId = def.requiresInventory!;
      const hasIt = state.hasItem(requiredId);
      const alreadyActive = state.equippedSlots[state.activeSlotIndex] === requiredId;
      if (hasIt && !alreadyActive) {
        return requiredId;
      }
    }
    return null;
  }

  /** Opened doors that lead somewhere — the game loop walks these to trigger transitions. */
  getOpenedDoorsWithDestination(): { x: number; y: number; destination: string }[] {
    if (!this.dirty) return this.cachedDoors;
    this.rebuildCaches();
    return this.cachedDoors;
  }

  private rebuildCaches() {
    this.cachedColliders = [];
    this.cachedDoors = [];
    for (const entry of this.active) {
      const def = INTERACTABLE_DEFS[entry.instance.type];

      // Opened doors become walkable transition zones
      if (entry.state !== MapObjectState.INTACT && entry.instance.destination && def.removesColliderOnDamage) {
        this.cachedDoors.push({
          x: entry.instance.x,
          y: entry.instance.y,
          destination: entry.instance.destination,
        });
      }

      // Skip collider if destroyed+removed
      if (entry.state === MapObjectState.DESTROYED && def.destroyedBehavior === DestroyedBehavior.REMOVE) continue;
      // Skip collider if damaged and def says to remove on damage
      if (entry.state !== MapObjectState.INTACT && def.removesColliderOnDamage) continue;

      this.cachedColliders.push({
        x: entry.instance.x * TILE_SIZE,
        y: entry.instance.y * TILE_SIZE,
        width: TILE_SIZE,
        height: TILE_SIZE,
      });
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
