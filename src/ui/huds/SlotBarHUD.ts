/**
 * SlotBarHUD — the equipment slot bar rendered as a DOM overlay at bottom-center.
 *
 * The active slot determines the equipped weapon and its damage; the slot-scroll keys
 * cycle between slots. Slots hold item *references* — a slot whose item is gone from
 * the inventory renders blank and behaves as empty.
 *
 * Shows no key hints of its own: what the held item's keys do is `GameKeyHintHUD`'s job.
 *
 * Also owns the gameplay-mode consume action. The floating heal number it used to draw is
 * now `showHealPopup` in `components/Popups`, since five systems needed it too.
 */
import { Action, Input, InputMode } from '../../components/Input';
import { debugRuntime } from '../../constants';
import { ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import { gameStore, WEAPON_SLOT_COUNT } from '../../state/gameStore';
// Type-only: both are injected after construction and only their types are needed here, so
// there is no reason to pull two systems into this module's runtime graph. (These were once
// type-only to break a cycle, back when the warning popup lived in this file and every system
// imported it from here; the popups now live in `components/Popups`, so no cycle remains.)
import type { DogSystem } from '../../systems/actors/DogSystem';
import type { MountedWeaponSystem } from '../../systems/gameplay/MountedWeaponSystem';
import type { PlacingSystem } from '../../systems/gameplay/PlacingSystem';
import { consumeInventoryItem } from '../../systems/gameplay/ItemConsumption';
import { ItemSystem } from '../../systems/gameplay/ItemSystem';
import { SoundSystem } from '../../systems/audio/SoundSystem';
import {
	consumeGhostHtml,
	consumeGhostVersion,
	injectConsumeGhostStyles,
	spawnConsumeGhost,
} from '../components/ConsumeGhost';
import { injectItemGridStyles } from '../components/ItemGrid';
import {
	equippedSlotCount,
	injectSlotCellStyles,
	OFFHAND_SILHOUETTE_SRC,
	OFFHAND_SLOT_INDEX,
	SLOT_GAP_U,
	type SlotBarMenuHost,
	type SlotBarMenuState,
	slotIconHtml,
	slotKeyHtml,
	slotQtyHtml,
	slotRarityHtml,
	slotSilhouetteHtml,
} from '../components/SlotCell';
import { cornerMarksHtml, UI_THEME, uiPx } from '../styles/SharedStyles';
import { UILayer } from '../Layers';
import { safeAreaRoot } from '../SafeArea';

/** The 24x24 off-hand silhouette's drawn size, matching the inventory's armor-slot ones. */
const OFFHAND_SILHOUETTE_U = 44;

export class SlotBarHUD implements SlotBarMenuHost {
	private container: HTMLDivElement;
	private row: HTMLDivElement;
	private slots: HTMLDivElement[] = [];
	private input: Input;
	private soundSystem: SoundSystem;
	private itemSystem: ItemSystem | null = null;
	private dogSystem: DogSystem | null = null;
	private placingSystem: PlacingSystem | null = null;
	private mountedWeaponSystem: MountedWeaponSystem | null = null;
	/** `setVisible`'s verdict; the bar also steps aside while mounted (see `update`). */
	private visible = true;
	private hiddenByMount = false;
	private lastRenderKey = '';
	/**
	 * What each slot's count badge said last render, keyed by slot index, so the *direction* of
	 * a change is known. `lastRenderKey` only reports that something changed, not what — and
	 * only a rise gets the pop.
	 *
	 * The itemId is stored alongside the count because a slot swapping to a different item is
	 * not a quantity change: equipping 30 rounds over a stack of 2 bandages would otherwise
	 * pop as though something had been picked up. Absent means "nothing to compare against",
	 * which is what keeps the first render after boot or a save load silent.
	 */
	private lastSlotCounts = new Map<number, { itemId: string; count: number }>();
	/**
	 * Set while the inventory menu is driving this bar; see `setMenuState`. `update()` clears it the
	 * moment gameplay owns the bar again, so the menu never has to hand it back.
	 */
	private menuState: SlotBarMenuState | null = null;

	constructor(input: Input, soundSystem: SoundSystem) {
		this.input = input;
		this.soundSystem = soundSystem;
		injectSlotCellStyles();
		// The menu's dim treatment is the grid's — see setMenuState.
		injectItemGridStyles();
		injectConsumeGhostStyles();
		this.container = document.createElement('div');
		this.container.id = 'hud-slot-bar';
		this.container.innerHTML = `
      <style>
        /*
         * No backing panel: the slots float over the world, each carrying its own ring. Flush
         * with the safe area's bottom edge — the gap to the screen edge is SafeArea's, not ours.
         */
        #hud-slot-bar {
          position: absolute;
          bottom: 0;
          left: 50%;
          transform: translateX(-50%);
          z-index: ${UILayer.HUD};
          pointer-events: none;
        }
        /* Over the inventory's backdrop while it borrows this bar — see setLifted. */
        #hud-slot-bar.hud-slot-bar--lifted {
          z-index: ${UILayer.MENU_HUD};
        }
        #hud-slot-bar .hud-slot-row {
          display: flex;
          gap: ${uiPx(SLOT_GAP_U)};
        }
        /* The 24x24 off-hand silhouette, drawn like the inventory's armor-slot ones. */
        #hud-slot-bar .slot-cell__silhouette {
          width: ${uiPx(OFFHAND_SILHOUETTE_U)};
          height: ${uiPx(OFFHAND_SILHOUETTE_U)};
        }
        /*
         * A one-shot pop when the count goes UP, so a pickup that stacks into a slot the
         * player isn't looking at still registers. The class is baked into the badge's
         * markup by render(), and the badge is rebuilt from scratch on every render — so
         * the animation replays with no timer to own and nothing to clean up.
         *
         * Transform-origin is bottom-right: the badge is pinned to that corner and scaling
         * from the centre would push it off the slot.
         */
        .slot-cell__qty.qty-bump {
          transform-origin: bottom right;
          animation: qty-bump 260ms ease-out;
        }
        @keyframes qty-bump {
          0%   { transform: scale(1);   color: ${UI_THEME.text}; }
          30%  { transform: scale(1.6); color: ${UI_THEME.confirmText}; }
          100% { transform: scale(1);   color: ${UI_THEME.text}; }
        }
        @media (prefers-reduced-motion: reduce) {
          .slot-cell__qty.qty-bump { animation: none; }
        }
      </style>
    `;

		this.row = document.createElement('div');
		this.row.className = 'hud-slot-row';
		this.container.appendChild(this.row);

		// The weapon slots, then the off-hand cell at OFFHAND_SLOT_INDEX.
		for (let i = 0; i <= OFFHAND_SLOT_INDEX; i++) {
			const slot = document.createElement('div');
			slot.className = 'slot-cell';
			this.row.appendChild(slot);
			this.slots.push(slot);
		}

		safeAreaRoot().appendChild(this.container);

		this.render();
		// Hidden until `index.ts` finishes booting and calls setVisible(true). The bar is built
		// mid-boot and its z-index outranks #loading-screen's, so a visible default paints the
		// HUD over the loading overlay.
		this.setVisible(false);
	}

	setItemSystem(sys: ItemSystem) {
		this.itemSystem = sys;
	}

	setDogSystem(sys: DogSystem) {
		this.dogSystem = sys;
	}

	setPlacingSystem(sys: PlacingSystem) {
		this.placingSystem = sys;
	}

	setMountedWeaponSystem(sys: MountedWeaponSystem) {
		this.mountedWeaponSystem = sys;
	}

	/** Handles slot cycling and the consume action, then re-renders if anything changed. */
	update() {
		// On a gun the slots can't be used or scrolled, so the bar steps aside like the key hints do.
		const mounted = this.mountedWeaponSystem?.isMounted() ?? false;
		if (mounted !== this.hiddenByMount) {
			this.hiddenByMount = mounted;
			this.applyDisplay();
		}

		if (this.input.getMode() !== InputMode.GAMEPLAY) return;
		// Gameplay owns the bar again — any cursor state the inventory menu borrowed is stale.
		this.menuState = null;

		if (this.input.justPressed(Action.SLOT_LEFT)) {
			gameStore.getState().cycleActiveSlot(-1);
			if (debugRuntime.overlayEnabled) this.logActiveSlot();
		}
		if (this.input.justPressed(Action.SLOT_RIGHT)) {
			gameStore.getState().cycleActiveSlot(1);
			if (debugRuntime.overlayEnabled) this.logActiveSlot();
		}

		// Loot takes priority over eating: a press with items underfoot picks them up, and a
		// hold that's sweeping up a pile never spills into consuming the active slot. Unlike
		// interactables, consuming needs a genuine new press — silently eating food the moment
		// the ground runs dry would waste a scarce item.
		const lootHasPriority =
			this.itemSystem?.didPickupThisFrame ||
			this.itemSystem?.pickupHoldActive ||
			this.itemSystem?.hasLootInRange();

		// Taming outranks eating: a bone is both consumable and the taming item, so without
		// this a press next to a dog would eat the bone instead of befriending the dog. The
		// dog system owns the press when it takes it (it also warns when no bone is held).
		const tamed = !lootHasPriority && this.dogSystem?.tryTameNearbyDog();

		// A mounted gun in reach outranks building and eating: the press climbs on. Dismounting is
		// the gun's own (this chain doesn't run in MOUNTED mode — see the guard above).
		const mounting =
			!lootHasPriority && !tamed && this.mountedWeaponSystem?.tryMount();

		// Build mode outranks eating: a press with a placeable held opens placement instead,
		// and while it's open the placing system owns the press entirely (it reads its own
		// keys) so W can't also consume the held item.
		const building =
			!lootHasPriority &&
			!tamed &&
			!mounting &&
			this.placingSystem?.tryEnterBuildMode();

		// Just after a pickup the held slot is probably the item that was grabbed; a press then is
		// most likely another pickup attempt, so eating waits out a short grace window.
		const inPickupGrace = this.itemSystem?.inConsumeGrace;

		if (
			this.input.justPressed(Action.CONSUME) &&
			!lootHasPriority &&
			!tamed &&
			!mounting &&
			!building &&
			!inPickupGrace
		) {
			this.tryConsume();
		}

		this.render();
	}

	/** Play-test debug log for the gameplay-mode active slot (Q/E scroll). */
	private logActiveSlot() {
		const state = gameStore.getState();
		const itemId = state.equippedSlots[state.activeSlotIndex] ?? 'empty';
		console.log(`[DEBUG] active slot: ${state.activeSlotIndex} item:${itemId}`);
	}

	/**
	 * Consumes the item in the active slot, and clears the slot once the last one is used up.
	 *
	 * *What* consuming does — heal, power-up buff, and whatever comes next — belongs to
	 * `consumeInventoryItem`, shared with the inventory menu's consume press. This method only
	 * picks the item and tidies the slot afterwards.
	 */
	private tryConsume() {
		const state = gameStore.getState();
		const itemId = state.equippedSlots[state.activeSlotIndex];
		if (!itemId) return;

		if (!consumeInventoryItem(itemId, this.soundSystem)) return;
		spawnConsumeGhost(`bar:${state.activeSlotIndex}`, itemId);

		if (!gameStore.getState().inventory.some((s) => s?.itemId === itemId)) {
			const slots = [...gameStore.getState().equippedSlots];
			for (let i = 0; i < slots.length; i++) {
				if (slots[i] === itemId) slots[i] = null;
			}
			gameStore.setState({ equippedSlots: slots });
		}
	}

	/**
	 * Lets the inventory menu borrow this bar for its own weapon-row cursor, so there is one slot
	 * bar on screen whichever side is driving it, rather than a second copy inside the menu. Called
	 * once per frame while the menu is open; `update()` hands the bar back the moment gameplay
	 * resumes, so nothing here has to be told when the menu closes.
	 */
	setMenuState(state: SlotBarMenuState) {
		this.menuState = state;
		this.render();
	}

	/** The DOM element behind slot `index`, so the inventory menu can anchor its tooltip to it. */
	getSlotElement(index: number): HTMLElement | null {
		return this.slots[index] ?? null;
	}

	/**
	 * Redraws the slot bar. Guarded by a key built from the rendered state, since this
	 * runs every frame and rebuilding the DOM needlessly is wasteful.
	 */
	private render() {
		const state = gameStore.getState();
		const { equippedSlots, activeSlotIndex, inventory } = state;
		const menu = this.menuState;

		const menuKey = menu
			? `${menu.highlightIndex}|${menu.isDestination}|${menu.dimmed}|${menu.holdRingHtml}`
			: '-';
		const key =
			activeSlotIndex +
			'|' +
			equippedSlots.join(',') +
			'|' +
			state.equippedOffhand +
			'|' +
			inventory.map((s) => (s ? s.itemId + s.quantity : '-')).join(',') +
			'|' +
			menuKey +
			'|' +
			consumeGhostVersion();
		if (key === this.lastRenderKey) return;
		this.lastRenderKey = key;

		for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
			const slot = this.slots[i];
			const itemId = equippedSlots[i];
			const isHighlighted = this.applyCellClass(slot, i, i === activeSlotIndex);

			const keySpan = slotKeyHtml(i + 1);
			// The ghost rides with the ring: both are overlays every branch below has to keep.
			const ringHtml =
				(isHighlighted ? (menu?.holdRingHtml ?? '') : '') +
				this.destinationMarksHtml(isHighlighted) +
				consumeGhostHtml(`bar:${i}`);

			if (!itemId) {
				slot.innerHTML = keySpan + ringHtml;
				this.lastSlotCounts.delete(i);
				continue;
			}

			const def = ITEM_REGISTRY[itemId];
			const invSlot = inventory.find((s) => s?.itemId === itemId);

			if (!def || !invSlot) {
				slot.innerHTML = keySpan + ringHtml;
				this.lastSlotCounts.delete(i);
				continue;
			}

			let html = keySpan;
			html += slotIconHtml(def) + slotRarityHtml(def);
			const count = equippedSlotCount(state, itemId);
			if (count !== null) {
				html += this.qtyBadgeHtml(i, itemId, count);
			} else {
				this.lastSlotCounts.delete(i);
			}
			html += ringHtml;
			slot.innerHTML = html;
		}

		this.renderOffhand(state);
	}

	/**
	 * The off-hand cell: the worn item's icon, or the off-hand silhouette when it is empty. It has no
	 * key number and is never the active slot, so in gameplay it is never lit.
	 */
	private renderOffhand(state: ReturnType<typeof gameStore.getState>) {
		const slot = this.slots[OFFHAND_SLOT_INDEX];
		const isHighlighted = this.applyCellClass(slot, OFFHAND_SLOT_INDEX, false);
		const ringHtml =
			(isHighlighted ? (this.menuState?.holdRingHtml ?? '') : '') +
			this.destinationMarksHtml(isHighlighted) +
			consumeGhostHtml(`bar:${OFFHAND_SLOT_INDEX}`);
		const itemId = state.equippedOffhand;
		const def =
			itemId && state.hasItem(itemId) ? ITEM_REGISTRY[itemId] : undefined;
		slot.innerHTML =
			(def
				? slotIconHtml(def) + slotRarityHtml(def)
				: slotSilhouetteHtml(OFFHAND_SILHOUETTE_SRC)) + ringHtml;
	}

	/** The cursor brackets on a pending equip's destination slot. */
	private destinationMarksHtml(isHighlighted: boolean): string {
		return isHighlighted && this.menuState?.isDestination
			? cornerMarksHtml()
			: '';
	}

	/**
	 * Sets cell `index`'s classes and returns whether it is lit. The menu's cursor replaces the live
	 * active slot as what gets lit, and only while it is actually on this bar — see SlotBarMenuState.
	 */
	private applyCellClass(
		slot: HTMLDivElement,
		index: number,
		isActive: boolean,
	): boolean {
		const menu = this.menuState;
		const isHighlighted = menu ? menu.highlightIndex === index : isActive;
		const classes = ['slot-cell'];
		if (index === OFFHAND_SLOT_INDEX) classes.push('slot-cell--hollow');
		if (isHighlighted) classes.push('slot-cell--lit');
		if (isHighlighted && menu?.isDestination) classes.push('destination');
		if (menu?.dimmed && !isHighlighted) classes.push('dimmed');
		slot.className = classes.join(' ');
		return isHighlighted;
	}

	/**
	 * The count badge for slot `index`, popping when the count has risen since the last render.
	 *
	 * Only a rise on a slot that already held *this same item* pops. A slot changing item, a
	 * count falling, and the very first render each pass silently — the effect is there to
	 * confirm a pickup landed, and firing it on an equip or a reload would spend its meaning.
	 */
	private qtyBadgeHtml(index: number, itemId: string, count: number): string {
		const previous = this.lastSlotCounts.get(index);
		const increased = previous?.itemId === itemId && count > previous.count;
		this.lastSlotCounts.set(index, { itemId, count });
		return slotQtyHtml(count, increased ? 'qty-bump' : '');
	}

	setVisible(visible: boolean) {
		this.visible = visible;
		this.applyDisplay();
	}

	/** Lifts the bar over a menu's backdrop while it borrows this bar — see InventoryOverlay. */
	setLifted(lifted: boolean) {
		this.container.classList.toggle('hud-slot-bar--lifted', lifted);
	}

	private applyDisplay() {
		this.container.style.display =
			this.visible && !this.hiddenByMount ? 'block' : 'none';
	}
}
