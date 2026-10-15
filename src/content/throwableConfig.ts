import { parse } from 'yaml';

/** `content/config/throwables.yaml`: how everything in flight behaves and sounds. Each key is documented in the YAML. */
export interface ThrowableConfig {
	sounds: {
		explosion: string;
		glassBreak: string;
		fireCrackle: string;
		throwWhoosh: string;
		impactThud: string;
		splash: string;
	};
	landingPitchVariation: number;
	explosionPitchVariation: number;
	iconSizePx: number;
	trailSpacingPx: number;
	arcPeakScale: number;
	flightDeceleration: number;
	rocketWobble: {
		waves: { amp: number; wavelength: number }[];
		jitter: number;
	};
	shadow: { width: number; height: number; alpha: number };
	fuseBlink: { rate: number; dimAlpha: number };
	flames: {
		countMin: number;
		countMax: number;
		spreadPx: number;
		minGapPx: number;
		fadeSeconds: number;
	};
	chainDelay: { min: number; max: number };
}

const MODULES = import.meta.glob<string>('/content/config/throwables.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

export const THROWABLE_CONFIG = parse(
	Object.values(MODULES)[0],
) as ThrowableConfig;
