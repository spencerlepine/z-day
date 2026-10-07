/**
 * InteractionPromptHUD — the priority chain behind the world-space interaction prompt.
 *
 * It owns no rendering. Every frame it asks each proximity source, in a fixed order,
 * whether it has something to offer, and hands the winner to `worldTooltipSystem` as a
 * prompt anchored over whatever produced it. The order is the point: one item can be valid
 * for several actions at once (a bone is both consumable and the taming item), so the chain
 * — not each system independently — decides who gets to speak.
 *
 * It also owns one thing that isn't the prompt, for want of a better home:
 * `syncBuildModeHint()`, which pushes build mode's two-key legend into the persistent
 * bottom-right strip (`menuKeyHint`).
 *
 * A required tool never needs equipping — carrying it is enough — so there is deliberately
 * no equip step between walking up to something and using it.
 */
import { Action } from '../../components/Input';
import { TAME_HINT_LABEL } from '../../entities/actors/DogTypes';
import { DogSystem } from '../../systems/actors/DogSystem';
import { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import { ItemSystem } from '../../systems/gameplay/ItemSystem';
import { PlacingSystem } from '../../systems/gameplay/PlacingSystem';
import type { MountedWeaponSystem } from '../../systems/gameplay/MountedWeaponSystem';
import type { SleepSystem } from '../../systems/gameplay/SleepSystem';
import { playerHeadAnchor, type TooltipPrompt, worldTooltipSystem } from '../../systems/feedback/WorldTooltipSystem';
import { menuKeyHint, HintSource, type KeyHint } from '../MenuKeyHintHUD';

/** Build mode's corner hint. Static — both presses are always available while placing. */
const BUILD_MODE_HINTS: KeyHint[] = [
  { action: Action.ATTACK, label: 'Place/Pickup' },
  { action: Action.MISC, label: 'Exit' },
];

/** On a mounted gun. The arrows aim; the strip names only the two keys that aren't obvious. */
const MOUNTED_HINTS: KeyHint[] = [
  { action: Action.ATTACK, label: 'Fire' },
  { action: Action.CONSUME, label: 'Dismount' },
];

export class InteractionPromptHUD {
  private itemSystem: ItemSystem;
  private interactableSystem: InteractableSystem;
  private placingSystem: PlacingSystem | null = null;
  private dogSystem: DogSystem | null = null;
  private mountedWeaponSystem: MountedWeaponSystem | null = null;
  private sleepSystem: SleepSystem | null = null;
  /** This frame's winning prompt, kept so `GameKeyHintHUD` can light its hand from it. */
  private activePrompt: TooltipPrompt | null = null;

  constructor(itemSystem: ItemSystem, interactableSystem: InteractableSystem) {
    this.itemSystem = itemSystem;
    this.interactableSystem = interactableSystem;
  }

  setPlacingSystem(placingSystem: PlacingSystem) {
    this.placingSystem = placingSystem;
  }

  setDogSystem(dogSystem: DogSystem) {
    this.dogSystem = dogSystem;
  }

  setMountedWeaponSystem(mountedWeaponSystem: MountedWeaponSystem) {
    this.mountedWeaponSystem = mountedWeaponSystem;
  }

  setSleepSystem(sleepSystem: SleepSystem) {
    this.sleepSystem = sleepSystem;
  }

  update() {
    this.syncBuildModeHint();
    // Re-asserted every frame: the tooltip diffs on the composed text, so repeating an
    // unchanged prompt rebuilds nothing.
    this.activePrompt = this.resolveHint();
    worldTooltipSystem.setPrompt(this.activePrompt?.silent ? null : this.activePrompt);
  }

  /**
   * The world-space prompt being shown this frame, or null. Its `action` is the key the prompt
   * has claimed — a press of it goes to the prompt, not to the held item.
   */
  getActivePrompt(): TooltipPrompt | null {
    return this.activePrompt;
  }

  /**
   * Build mode is a *mode*, not a proximity prompt: it needs two keys spelled out and it
   * holds for as long as the mode is live, so it belongs in the persistent corner strip
   * rather than in a bubble over the player. `update()` already runs every frame in both
   * the build-mode and the normal game-loop paths.
   */
  private syncBuildModeHint() {
    const hints = this.placingSystem?.isActive() ? BUILD_MODE_HINTS
      : this.mountedWeaponSystem?.isMounted() ? MOUNTED_HINTS
      : null;
    menuKeyHint.set(HintSource.GAMEPLAY, hints);
  }

  private resolveHint(): TooltipPrompt | null {
    // Build mode's own hint is in the corner strip, and none of the proximity prompts below
    // apply while placing — so nothing is offered rather than advertising a stale press.
    if (this.placingSystem?.isActive()) return null;
    // Mounted is a mode too, with its legend in the corner strip; nothing nearby is reachable.
    if (this.mountedWeaponSystem?.isMounted()) return null;

    if (this.placingSystem?.canCutBarbwireInRange()) {
      return { action: Action.ATTACK, label: 'to cut', anchor: playerHeadAnchor };
    }

    // Loot draws no bubble: ItemSystem whitens the target's outline instead.
    const loot = this.itemSystem.getPickupTarget();
    if (loot) {
      return { action: Action.CONSUME, label: '', anchor: () => loot.tooltipAnchor(), silent: true };
    }

    // Untamed dog in reach (the getter returns null once the tamed-dog cap is reached, so
    // an action that would fail is never offered).
    const tameableDog = this.dogSystem?.getTameableDogInRange();
    if (tameableDog) {
      return { action: Action.CONSUME, label: TAME_HINT_LABEL, anchor: () => tameableDog.tooltipAnchor() };
    }

    // A mounted gun in reach (null while already mounted).
    const gun = this.mountedWeaponSystem?.getMountableInRange();
    if (gun) {
      return { action: Action.CONSUME, label: '', anchor: gun.anchor, showInCombat: gun.showInCombat };
    }

    // A bed or sleeping bag in reach. Offered even when the press would be refused (combat,
    // daylight) — the press then swaps it for the warning.
    const bed = this.sleepSystem?.getSleepSpotInRange();
    if (bed) {
      return { action: Action.ATTACK, label: 'to sleep', anchor: bed.anchor };
    }

    // Interactable proximity hint — label comes directly from the def
    return this.interactableSystem.getPlayerProximityHint();
  }

  setVisible(visible: boolean) {
    if (!visible) {
      this.activePrompt = null;
      worldTooltipSystem.setPrompt(null);
    }
  }
}
