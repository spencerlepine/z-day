/**
 * InteractableSystem — spawning, collision, and interaction for world objects.
 *
 * Reads interactables from map chunk JSON, checks persistence state, and manages
 * their lifecycle (render, collide, interact, mark done). Exposes colliders for
 * PlayerSystem to check during movement.
 */
import { Assets, Container, Sprite, Texture } from 'pixi.js';
import { TILE_SIZE } from '../constants';
import { INTERACTABLE_DEFS, MapInteractable } from '../entities/InteractableRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AABB } from '../components/Physics';
import { Input } from '../components/Input';
import { SoundSystem } from './SoundSystem';
import { ItemSystem } from './ItemSystem';
import { showWarningPopup } from '../ui/HudSlotBar';

interface ActiveInteractable {
  mapId: string;
  instance: MapInteractable;
  sprite: Sprite;
  interacted: boolean;
}

const INTERACT_RADIUS = TILE_SIZE * 1.5;

export class InteractableSystem {
  private active: ActiveInteractable[] = [];
  private worldContainer: Container;
  private input: Input;
  private soundSystem: SoundSystem;
  private itemSystem: ItemSystem;
  private cachedColliders: AABB[] = [];
  private cachedDoors: { x: number; y: number; destination: string }[] = [];
  private dirty = true;
  private textureCache = new Map<string, Texture>();

  constructor(worldContainer: Container, input: Input, soundSystem: SoundSystem, itemSystem: ItemSystem) {
    this.worldContainer = worldContainer;
    this.input = input;
    this.soundSystem = soundSystem;
    this.itemSystem = itemSystem;
  }

  spawnForChunk(mapId: string, interactables: MapInteractable[]) {
    this.clearAll();
    const state = gameStore.getState();

    for (const instance of interactables) {
      const def = INTERACTABLE_DEFS[instance.type];
      if (!def) continue;

      const alreadyInteracted = state.isInteracted(mapId, instance.id);

      if (alreadyInteracted && def.disappearsOnInteract) continue;

      const spritePath = alreadyInteracted ? def.openSprite : def.closedSprite;
      const sprite = new Sprite(Texture.WHITE);
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE * def.tileHeight;
      sprite.tint = alreadyInteracted ? def.openColor : def.closedColor;
      sprite.x = instance.x * TILE_SIZE;
      sprite.y = instance.y * TILE_SIZE - (def.tileHeight - 1) * TILE_SIZE;
      this.worldContainer.addChild(sprite);
      this.loadSpriteTexture(spritePath, sprite);

      this.active.push({
        mapId,
        instance,
        sprite,
        interacted: alreadyInteracted,
      });
    }
  }

  clearAll() {
    for (const entry of this.active) {
      this.worldContainer.removeChild(entry.sprite);
    }
    this.active = [];
    this.dirty = true;
  }

  getColliders(): AABB[] {
    if (!this.dirty) return this.cachedColliders;
    this.rebuildCaches();
    return this.cachedColliders;
  }

  update(_dt: number) {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    for (const entry of this.active) {
      if (entry.interacted) continue;

      const def = INTERACTABLE_DEFS[entry.instance.type];
      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;

      const dx = entityCX - playerCX;
      const dy = entityCY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const radius = def.interactAction === 'attack'
        ? PLAYER_STATS.attackRadius * TILE_SIZE
        : INTERACT_RADIUS;

      if (dist > radius) continue;

      if (def.interactAction === 'attack' && this.input.justPressed('attack')) {
        if (def.requiresInventory) {
          if (!state.hasItem(def.requiresInventory)) {
            showWarningPopup('Unable to break');
            this.soundSystem.play('/sfx/interface/interface2.wav');
            continue;
          }
        }
        this.executeInteraction(entry);
        return;
      } else if (def.interactAction === 'consume' && this.input.justPressed('consume')) {
        if (def.requiresInventory) {
          if (!state.hasItem(def.requiresInventory)) {
            showWarningPopup('Unable to open');
            this.soundSystem.play('/sfx/interface/interface2.wav');
            continue;
          }
        }

        const requiresKey = entry.instance.requiresKey ?? def.requiresKey;
        if (requiresKey) {
          if (!state.hasItem(requiresKey)) {
            showWarningPopup('Needs a key');
            this.soundSystem.play('/sfx/interface/interface2.wav');
            continue;
          }
          state.removeFromInventory(requiresKey, 1);
        }

        this.executeInteraction(entry);
        return;
      }
    }
  }

  private executeInteraction(entry: ActiveInteractable) {
    const def = INTERACTABLE_DEFS[entry.instance.type];
    entry.interacted = true;
    this.dirty = true;

    const state = gameStore.getState();
    state.markInteracted(entry.mapId, entry.instance.id);

    this.soundSystem.play(def.interactSound);

    if (def.lootTable) {
      const entityCX = entry.instance.x * TILE_SIZE + TILE_SIZE / 2;
      const entityCY = entry.instance.y * TILE_SIZE + TILE_SIZE / 2;
      for (const loot of def.lootTable) {
        if (Math.random() < loot.chance) {
          const qty = Math.floor(Math.random() * (loot.maxQuantity - loot.minQuantity + 1)) + loot.minQuantity;
          this.itemSystem.spawnDrop(loot.itemId, qty, entityCX, entityCY);
        }
      }
    }

    if (def.disappearsOnInteract) {
      this.worldContainer.removeChild(entry.sprite);
    } else {
      this.loadSpriteTexture(def.openSprite, entry.sprite);
    }

  }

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
      if (entry.interacted && entry.instance.destination && !def.breakable) {
        this.cachedDoors.push({
          x: entry.instance.x,
          y: entry.instance.y,
          destination: entry.instance.destination,
        });
      }
      if (entry.interacted && def.disappearsOnInteract) continue;
      if (entry.interacted && entry.instance.destination) continue;
      this.cachedColliders.push({
        x: entry.instance.x * TILE_SIZE,
        y: entry.instance.y * TILE_SIZE,
        width: TILE_SIZE,
        height: TILE_SIZE,
      });
    }
    this.dirty = false;
  }

  private async loadSpriteTexture(path: string, sprite: Sprite) {
    const cached = this.textureCache.get(path);
    if (cached) {
      sprite.texture = cached;
      sprite.tint = 0xffffff;
      return;
    }
    try {
      const texture = await Assets.load(path);
      if (texture && texture !== Texture.EMPTY) {
        texture.source.scaleMode = 'nearest';
        this.textureCache.set(path, texture);
        sprite.texture = texture;
        sprite.tint = 0xffffff;
      }
    } catch {
      // keep fallback color
    }
  }
}
