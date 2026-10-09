/**
 * BarRenderer — draws the small bars that float above entities (the health bars of enemies, bosses,
 * dogs and deer; the overheat bar) in the Bunker chrome: a dark outer ring, a metal rim lit along
 * its top, and a recessed track the fill runs along in hard bands, never a blend.
 *
 * **Positioned by the world, sized by the UI** — the world tooltip's rule. The world zoom is picked
 * to frame a tile band, so a bar drawn in world pixels came out a different weight at every zoom.
 * A bar is drawn instead in *bar pixels* — `uiSizedWorldText().pixel` screen px each, the bubble's
 * own unit — and its Graphics is counter-scaled by `pixel / zoom`, so its ring and rim are one crisp
 * step at every size and match the bubbles beside it. Only its width is world-derived: a bar still
 * spans its owner's hitbox.
 *
 * One style table rather than colours per call site, so every bar reads as the same hardware and a
 * new one is a `BAR_STYLES` entry, not a new draw path.
 */
import { Color, Graphics } from 'pixi.js';
import { uiSizedWorldText } from '../../ui/styles/GameText';
import { UI_THEME } from '../../ui/styles/SharedStyles';
import { viewport } from '../render/ViewportSystem';

/** One bar's look. `fill` is its rows top to bottom — one colour per row of the track. */
export interface BarStyle {
	rimLit: string;
	rim: string;
	rimShade: string;
	fill: string[];
	/** Fraction of the track between segment ticks; a long bar reads its value by them. */
	tickEvery?: number;
	/** A thermometer bulb on the left end, always full of the fill's colours. */
	bulb?: boolean;
}

/** The ring and the rim, each one bar pixel, around every side of the track. */
const CHROME = 2;

/** The narrowest track, in bar pixels, so a bar over a small hitbox still reads as a bar. */
const MIN_TRACK = 4;

/** The bulb's outline, as [x start, width] per row of an 8×8 grid; its rim and fill are this inset by one and two. */
const BULB_RING: [number, number][] = [
	[2, 4],
	[1, 6],
	[0, 8],
	[0, 8],
	[0, 8],
	[0, 8],
	[1, 6],
	[2, 4],
];
const BULB_SIZE = BULB_RING.length;
/** Columns the bulb shares with the bar's left end, so its fill runs into the track. */
const BULB_OVERLAP = 2;
/** Multiplier for the bulb fill's rounded-off corners. */
const BULB_CORNER_SHADE = 0.8;
/** How far the bulb stands proud of the bar, above and below. */
const BULB_PAD = (BULB_SIZE - (2 + CHROME * 2)) / 2;

const METAL_RIM = {
	rimLit: UI_THEME.metalLight,
	rim: UI_THEME.metal,
	rimShade: UI_THEME.metalShade,
};

export const BAR_STYLES = {
	health: { ...METAL_RIM, fill: [UI_THEME.statBarHpLit, UI_THEME.statBarHp] },
	/** A boss: a row taller, with ticks every tenth — the fight is long, so the bar is read often. */
	boss: {
		...METAL_RIM,
		fill: [UI_THEME.statBarHpLit, UI_THEME.statBarHp, UI_THEME.statBarHpShade],
		tickEvery: 0.1,
	},
	/** Heat low: green — the gun has room. */
	heatCool: {
		...METAL_RIM,
		bulb: true,
		fill: [UI_THEME.heatCoolLit, UI_THEME.heatCool],
	},
	/** Heat climbing: orange. */
	heat: {
		...METAL_RIM,
		bulb: true,
		fill: [UI_THEME.heatWarmLit, UI_THEME.heatWarm],
	},
	/** Heat near the cap: red, as a warning that the next shots will lock the gun out. */
	heatHot: {
		...METAL_RIM,
		bulb: true,
		fill: [UI_THEME.heatHotLit, UI_THEME.heatHot],
	},
	/** The cap blink and the lockout: the fill goes white-hot; the rim stays metal. */
	heatPeak: {
		...METAL_RIM,
		bulb: true,
		fill: [UI_THEME.heatWhiteLit, UI_THEME.heatWhite],
	},
} satisfies Record<string, BarStyle>;

/** `color` with each channel scaled by `factor` (`Color.multiply` takes a colour, not a number). */
function shade(color: string, factor: number): number {
	const [r, g, b] = new Color(color).toArray();
	return new Color([r * factor, g * factor, b * factor]).toNumber();
}

/** A bar's height in world px — for the callers that stack things above it. */
export function barHeight(style: BarStyle): number {
	return (
		((style.fill.length + CHROME * 2 + (style.bulb ? BULB_PAD * 2 : 0)) *
			uiSizedWorldText().pixel) /
		viewport.scale
	);
}

/**
 * Clears `g` and draws a bar `width` world px wide at its local origin, filled left-to-right to
 * `fraction` (clamped to 0..1); an empty bar still shows its ring and track. Sets `g`'s scale, and
 * returns the bar's drawn size in world px, which the caller places it by.
 *
 * Does not set `g.x` / `g.y` or `g.visible` — the caller owns placement and visibility.
 */
export function drawBar(
	g: Graphics,
	width: number,
	fraction: number,
	style: BarStyle,
): { width: number; height: number } {
	const { pixel } = uiSizedWorldText();
	const zoom = viewport.scale;
	const w = Math.max(
		MIN_TRACK + CHROME * 2,
		Math.round((width * zoom) / pixel),
	);
	const h = style.fill.length + CHROME * 2;
	const track = w - CHROME * 2;
	const filled = Math.round(track * Math.max(0, Math.min(1, fraction)));

	const ox = style.bulb ? BULB_SIZE - BULB_OVERLAP : 0;
	const oy = style.bulb ? BULB_PAD : 0;

	g.clear();
	if (style.bulb)
		BULB_RING.forEach(([x, bw], row) =>
			g.rect(x, row, bw, 1).fill({ color: UI_THEME.bgBlack }),
		);
	// The ring, its corner pixel cut — the stepped chamfer, as two rects.
	g.rect(ox + 1, oy, w - 2, h)
		.rect(ox, oy + 1, w, h - 2)
		.fill({ color: UI_THEME.bgBlack });
	g.rect(ox + 1, oy + 1, w - 2, h - 2).fill({ color: style.rim });
	g.rect(ox + 1, oy + 1, w - 2, 1).fill({ color: style.rimLit });
	g.rect(ox + 1, oy + h - 2, w - 2, 1).fill({ color: style.rimShade });
	g.rect(ox + CHROME, oy + CHROME, track, h - CHROME * 2).fill({
		color: UI_THEME.bgBlack,
	});
	style.fill.forEach((color, row) => {
		if (filled > 0)
			g.rect(ox + CHROME, oy + CHROME + row, filled, 1).fill({ color });
	});
	if (style.tickEvery) {
		for (let t = style.tickEvery; t < 1 - 1e-6; t += style.tickEvery) {
			const x = CHROME + Math.round(track * t);
			if (x < CHROME + filled)
				g.rect(ox + x, oy + CHROME, 1, h - CHROME * 2).fill({
					color: UI_THEME.bgBlack,
				});
		}
	}
	if (style.bulb) {
		// The ring first, so the bar's chrome draws over it; then the rim and fill over the bar's left
		// end, which is what lets the bulb's fill run into the track.
		const lastRow = BULB_SIZE - 1;
		const fillAt = (row: number) =>
			style.fill[
				Math.min(style.fill.length - 1, Math.max(0, row - (oy + CHROME)))
			];
		BULB_RING.forEach(([x, bw], row) => {
			const color =
				row <= oy + 1
					? style.rimLit
					: row >= oy + h - 2
						? style.rimShade
						: style.rim;
			if (row > 0 && row < lastRow)
				g.rect(x + 1, row, bw - 2, 1).fill({ color });
		});
		for (let row = CHROME; row < BULB_SIZE - CHROME; row++) {
			const [x, bw] = BULB_RING[row];
			const reach =
				row >= oy + CHROME && row < oy + CHROME + style.fill.length
					? BULB_SIZE
					: x + bw - 2;
			g.rect(x + 2, row, reach - (x + 2), 1).fill({ color: fillAt(row) });
		}
		// The fill's left corners a shade darker, so the 4×4 reads round.
		for (const row of [CHROME, lastRow - CHROME]) {
			g.rect(BULB_RING[row][0] + 2, row, 1, 1).fill({
				color: shade(fillAt(row), BULB_CORNER_SHADE),
			});
		}
	}
	g.scale.set(pixel / zoom);
	return {
		width: ((w + ox) * pixel) / zoom,
		height: ((h + oy * 2) * pixel) / zoom,
	};
}

/**
 * Places `g` with its top-left at world (`x`, `y`), snapped to whole **screen** pixels when it
 * renders. Snapped at render time, against the parent's live offset, because the bars are positioned
 * in the actors' update — before the camera has moved for the frame — and a bar off the screen-pixel
 * grid smears its one-pixel ring. See `WorldTooltipSystem.syncPosition` for the same snap.
 */
export function placeBar(g: Graphics, x: number, y: number) {
	g.onRender = () => {
		const parent = g.parent;
		if (!parent) return;
		const zoom = viewport.scale;
		g.x = (Math.round(parent.x + x * zoom) - parent.x) / zoom;
		g.y = (Math.round(parent.y + y * zoom) - parent.y) / zoom;
	};
	g.x = x;
	g.y = y;
}
