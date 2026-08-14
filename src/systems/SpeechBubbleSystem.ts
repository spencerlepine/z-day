/**
 * SpeechBubbleSystem — transient speech bubbles anchored to the player in world space.
 *
 * Bubbles live in a dedicated stage layer that mirrors the world container's transform
 * (see `speechBubbleLayer` in index.ts) so they draw above every other world visual —
 * enemies, walk-behind tiles, and loot labels — while still tracking world coordinates.
 * The camera transform applied each frame keeps them locked to the player's head. Position
 * is recomputed from the live store position every update, which means the bubble
 * follows the player if they move while it is still on screen.
 *
 * A single bubble is shown at a time — a new message replaces the current one rather
 * than stacking into an unreadable pile.
 */
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { viewport } from './ViewportSystem';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';

/** Gap in world pixels between the player's sprite top and the bubble's tail tip. */
const HEAD_GAP = 1;

/** Bubble padding and tail geometry, in world pixels. */
const PADDING_X = 4;
const PADDING_Y = 2;
const TAIL_WIDTH = 6;
const TAIL_HEIGHT = 4;
const CORNER_RADIUS = 3;

/** Shared text style for the bubble message. */
const BUBBLE_TEXT_STYLE = new TextStyle({
  fontFamily: 'monospace',
  fontSize: 7,
  fontWeight: 'bold',
  fill: '#000000',
});

/**
 * The bubble lives inside the zoomed world container, so a bitmap rasterized at
 * resolution 1 gets stretched and turns mushy. Rendering at the world zoom (times the
 * display density) makes the glyphs land on real device pixels instead of being upscaled —
 * same reasoning as lootLabelResolution in ItemSystem, and read live for the same reason.
 */
const bubbleTextResolution = () => viewport.scale * (window.devicePixelRatio || 1);

/** Seconds of the bubble's lifetime spent fading out at the end. */
const FADE_DURATION = 0.25;

const BUBBLE_FILL = 0xffffff;
const BUBBLE_BORDER = 0xaaaaaa;

export class SpeechBubbleSystem {
  private worldContainer: Container | null = null;
  private bubble: Container | null = null;
  private lifetime = 0;
  private maxLifetime = 0;

  /** Called once at boot with the camera-transformed speech bubble layer. */
  init(worldContainer: Container) {
    this.worldContainer = worldContainer;
  }

  /**
   * Shows `message` above the player for `duration` seconds, replacing any live bubble.
   * No-ops before init() so callers never need to null-check the system.
   */
  showOnPlayer(message: string, duration: number) {
    if (!this.worldContainer) return;

    this.clear();

    const text = new Text({
      text: message,
      style: BUBBLE_TEXT_STYLE,
      resolution: bubbleTextResolution(),
    });
    text.x = PADDING_X;
    text.y = PADDING_Y;

    // Ceil so the box always fully contains the glyphs while its edges and tail still
    // land on whole world pixels.
    const boxW = Math.ceil(text.width) + PADDING_X * 2;
    const boxH = Math.ceil(text.height) + PADDING_Y * 2;

    const background = new Graphics();
    background
      .roundRect(0, 0, boxW, boxH, CORNER_RADIUS)
      .fill({ color: BUBBLE_FILL })
      .stroke({ color: BUBBLE_BORDER, width: 1 });
    // Tail points down toward the player's head, centered under the box.
    background
      .poly([
        boxW / 2 - TAIL_WIDTH / 2, boxH,
        boxW / 2 + TAIL_WIDTH / 2, boxH,
        boxW / 2, boxH + TAIL_HEIGHT,
      ])
      .fill({ color: BUBBLE_FILL });

    const bubble = new Container();
    bubble.addChild(background);
    bubble.addChild(text);
    // Anchor at the tail tip so positioning only needs the player's head point.
    // Rounded for the same pixel-alignment reason as syncPosition().
    bubble.pivot.set(Math.round(boxW / 2), boxH + TAIL_HEIGHT);

    this.worldContainer.addChild(bubble);
    this.bubble = bubble;
    this.lifetime = 0;
    this.maxLifetime = duration;
    this.syncPosition();
  }

  /** Advances the active bubble's fade and re-anchors it to the player. */
  update(dt: number) {
    if (!this.bubble) return;

    this.lifetime += dt;
    if (this.lifetime >= this.maxLifetime) {
      this.clear();
      return;
    }

    const remaining = this.maxLifetime - this.lifetime;
    this.bubble.alpha = remaining < FADE_DURATION ? remaining / FADE_DURATION : 1;
    this.syncPosition();
  }

  /** Removes the active bubble immediately (map changes, death, respawn). */
  clear() {
    if (!this.bubble) return;
    this.bubble.parent?.removeChild(this.bubble);
    this.bubble.destroy({ children: true });
    this.bubble = null;
  }

  /**
   * Places the bubble's tail tip just above the player's sprite top. The store position
   * is the hitbox top-left, and the sprite is drawn inset by hitboxOffsetY above it.
   *
   * Both axes are rounded to whole world pixels. The player's position is fractional
   * while walking, and letting the bubble sit on half-pixels makes its border and tail
   * shimmer as it slides between pixel boundaries.
   */
  private syncPosition() {
    if (!this.bubble) return;
    const { x, y } = gameStore.getState().playerPosition;
    this.bubble.x = Math.round(x + PLAYER_STATS.hitboxW / 2);
    this.bubble.y = Math.round(y - PLAYER_STATS.hitboxOffsetY - HEAD_GAP);
  }
}

/** Shared instance — UI helpers call this without threading the system through. */
export const speechBubbleSystem = new SpeechBubbleSystem();
