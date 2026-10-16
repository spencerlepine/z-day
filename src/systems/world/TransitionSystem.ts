/**
 * TransitionSystem — fade-to-black overlay and async map swap orchestration.
 *
 * Generic: knows nothing about doors, interactables, or enemies.
 * Receives a destination mapId and cleanup/load callbacks from the game loop.
 * Blocks all gameplay input while transitioning.
 * Displays location name and danger level during transition.
 *
 * Timed in simulation ticks, never wall time: `update()` is called once per `runTick`, and it
 * both steps the overlay's fade and releases every pending wait. So a transition takes the same
 * game time when a recorder drives the clock at any capture speed, and the same 0.4 s fades a
 * player always saw at 60 ticks/s.
 */
import { SIM_DT } from '../../constants';
import { Difficulty } from '../../entities/actors/EnemyTypes';
import { LocationCard } from '../../ui/components/LocationCard';
import { UILayer } from '../../ui/Layers';
import type { StorySceneId } from '../../entities/world/StoryScenes';

/** Details of the newly loaded map, shown on the transition card. */
interface TransitionInfo {
	name?: string;
	difficulty?: Difficulty;
	cutscene?: StorySceneId;
	indoor?: boolean;
}

/** Milliseconds for the fade-out and fade-in halves of a transition. */
const FADE_MS = 400;

/** Milliseconds the location card lingers over gameplay after the fade-in completes. */
const LABEL_LINGER_MS = 1500;

/** Milliseconds the location card takes to fade in/out. */
const LABEL_FADE_MS = 300;

/**
 * Ticks to let pass, still fully black, after the new map is built. Two is the minimum that
 * guarantees a complete frame was presented: the first flushes the new display list and texture
 * uploads, the second confirms it reached the screen.
 */
const SETTLE_TICKS = 2;

/** Extra milliseconds held fully black after the map loads, so the new room's mobs can spawn. */
const SPAWN_HOLD_MS = 150;

/** Milliseconds from a transition's start to its fade-in: the fade-out plus the black hold. */
export const TRANSITION_TO_FADE_IN_MS = FADE_MS + SPAWN_HOLD_MS;

/** Whole ticks in `ms` milliseconds of game time. */
const ticksFor = (ms: number) => Math.round(ms / 1000 / SIM_DT);

/** Smoothstep, close to the CSS `ease` the overlay's fade used. */
const ease = (t: number) => t * t * (3 - 2 * t);

/** The overlay's opacity moving from `from` to `to` over `total` ticks. */
interface Fade {
	from: number;
	to: number;
	elapsed: number;
	total: number;
}

export class TransitionSystem {
	private overlay: HTMLDivElement;
	private locationCard = new LocationCard(LABEL_FADE_MS);
	private _transitioning = false;
	private opacity = 0;
	private fade: Fade | null = null;
	/** Pending `wait`s, each with the ticks it still has to wait. */
	private waits: { ticks: number; resolve: () => void }[] = [];

	get transitioning(): boolean {
		return this._transitioning;
	}

	/** No transition running and the overlay fully faded out: the new map is what's on screen. */
	get settled(): boolean {
		return !this._transitioning && this.fade === null && this.opacity === 0;
	}

	constructor() {
		this.overlay = document.createElement('div');
		this.overlay.id = 'transition-overlay';
		this.overlay.style.cssText = `
      position: fixed; inset: 0; background: var(--ui-bg-deep);
      opacity: 0; pointer-events: none; z-index: ${UILayer.SCENE_FADE};
    `;
		(document.getElementById('game-container') || document.body).appendChild(
			this.overlay,
		);
	}

	/**
	 * Fades to black, swaps the map via the supplied callbacks, then fades back in and
	 * shows the destination's name and danger level.
	 *
	 * `cleanup` tears down the old map's entities; `load` brings up the new one and
	 * returns its display info. Input stays blocked (via `transitioning`) only until the
	 * fade-in finishes — the location card then lingers un-awaited so it never holds up
	 * player control.
	 */
	async transition(
		destination: string,
		cleanup: () => void,
		load: (mapId: string) => Promise<TransitionInfo | undefined>,
		beforeLabel?: (info: TransitionInfo | undefined) => Promise<void>,
	): Promise<void> {
		if (this._transitioning) return;
		this._transitioning = true;

		await this.fadeTo(1);

		// Swap the map while the screen is fully black, so no pop is visible.
		cleanup();
		const info = await load(destination);

		// `load` only builds the display list — the renderer hasn't drawn it yet, and a
		// newly loaded tileset's texture isn't uploaded to the GPU until the first frame
		// that samples it. Yielding for a couple of frames while the overlay is still fully
		// opaque means the first frame the player can see is already complete, instead of
		// the new map's walls popping in a frame or two into the fade.
		await this.wait(SETTLE_TICKS + ticksFor(SPAWN_HOLD_MS));

		// The fade is above story UI, so lower it before opening the cutscene. Keep the transition
		// gate released while the story is paging so the game loop can drive its input.
		const fadeIn = this.fadeTo(0);
		this._transitioning = false;
		if (beforeLabel) await fadeIn;
		if (beforeLabel) await beforeLabel(info);

		// Rooms entered through a door carry no card — only overworld maps announce themselves.
		if (!info?.indoor)
			this.announce(info?.name ?? destination, info?.difficulty);

		await (beforeLabel ? this.fadeTo(0) : fadeIn);
	}

	/**
	 * Shows the location card over live gameplay, then fades it out after `LABEL_LINGER_MS`.
	 * Called by `transition` for a map's arrival and by the game loop when the player walks
	 * into an overworld area. Never awaited, so it never holds up player control; a second call
	 * while the card is up just restarts it with the new name.
	 */
	announce(name: string, difficulty?: Difficulty): void {
		this.locationCard.show(name, difficulty);
		void this.wait(ticksFor(LABEL_LINGER_MS)).then(() => {
			this.locationCard.hide();
		});
	}

	/** Hides the location card under a full-screen surface (pause, title); its linger keeps ticking. */
	setCardVisible(visible: boolean): void {
		this.locationCard.setVisible(visible);
	}

	/**
	 * Fades to black, runs `atBlack` while the screen is covered, holds `holdMs`, and fades back
	 * in — a transition with no map swap and no card. Input is released as the fade-in starts, the
	 * same as `transition`.
	 */
	async fadeThrough(atBlack: () => void, holdMs: number): Promise<void> {
		if (this._transitioning) return;
		this._transitioning = true;

		await this.fadeTo(1);
		atBlack();
		await this.wait(ticksFor(holdMs));

		const fadeIn = this.fadeTo(0);
		this._transitioning = false;
		await fadeIn;
	}

	/** One tick: steps the overlay's fade and counts down every pending wait. */
	update(): void {
		if (this.fade) {
			const f = this.fade;
			f.elapsed++;
			this.setOpacity(
				f.from + (f.to - f.from) * ease(Math.min(1, f.elapsed / f.total)),
			);
			if (f.elapsed >= f.total) this.fade = null;
		}
		if (this.waits.length === 0) return;
		const due = this.waits.filter((w) => --w.ticks <= 0);
		if (due.length === 0) return;
		this.waits = this.waits.filter((w) => w.ticks > 0);
		for (const w of due) w.resolve();
	}

	/** Starts fading the overlay to `opacity`; resolves once the fade's `FADE_MS` has passed. */
	private fadeTo(opacity: number): Promise<void> {
		const total = ticksFor(FADE_MS);
		this.fade = { from: this.opacity, to: opacity, elapsed: 0, total };
		return this.wait(total);
	}

	private setOpacity(opacity: number) {
		this.opacity = opacity;
		this.overlay.style.opacity = String(opacity);
	}

	/** Resolves after `ticks` more calls to `update`. */
	private wait(ticks: number): Promise<void> {
		return new Promise((resolve) => this.waits.push({ ticks, resolve }));
	}
}
