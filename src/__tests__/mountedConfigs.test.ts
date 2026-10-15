import { describe, expect, it } from 'vitest';
import { MOUNTED_WEAPON_CONFIG } from '../content/mountedWeaponConfig';
import { THROWABLE_CONFIG } from '../content/throwableConfig';

// Both files are read with a bare cast, so a missing or misspelled key would surface only as NaN in play.
const num = expect.any(Number) as number;
const path = expect.stringMatching(
	/^\/(art|audio)\/[\w./-]+\.(png|ogg)$/,
) as string;

describe('content/config handling files', () => {
	it('gives mounted-weapons.yaml every key the game reads', () => {
		expect(MOUNTED_WEAPON_CONFIG).toStrictEqual({
			cursorTexture: path,
			cursorScreenPad: { x: num, y: num },
			cursorStart: { spreadDegrees: num, distance: [num, num] },
			overheatPulsePeriod: num,
			cameraLead: { fraction: num, max: num },
			outlineDepthBias: num,
			prompt: { hullLiftPx: num, unhulledTipPx: num },
			dryFireSound: path,
		});
	});

	it('gives throwables.yaml every key the game reads', () => {
		expect(THROWABLE_CONFIG).toStrictEqual({
			sounds: {
				explosion: path,
				glassBreak: path,
				fireCrackle: path,
				throwWhoosh: path,
				impactThud: path,
				splash: path,
			},
			landingPitchVariation: num,
			explosionPitchVariation: num,
			iconSizePx: num,
			trailSpacingPx: num,
			arcPeakScale: num,
			flightDeceleration: num,
			rocketWobble: {
				waves: expect.arrayContaining([{ amp: num, wavelength: num }]) as [],
				jitter: num,
			},
			shadow: { width: num, height: num, alpha: num },
			fuseBlink: { rate: num, dimAlpha: num },
			flames: {
				countMin: num,
				countMax: num,
				spreadPx: num,
				minGapPx: num,
				fadeSeconds: num,
			},
			chainDelay: { min: num, max: num },
		});
		expect(THROWABLE_CONFIG.flames.countMin).toBeLessThanOrEqual(
			THROWABLE_CONFIG.flames.countMax,
		);
		expect(THROWABLE_CONFIG.chainDelay.min).toBeLessThanOrEqual(
			THROWABLE_CONFIG.chainDelay.max,
		);
	});
});
