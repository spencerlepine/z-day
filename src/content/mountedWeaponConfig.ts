import { parse } from 'yaml';

/** `content/config/mounted-weapons.yaml`: how every mounted gun handles. Each key is documented in the YAML. */
export interface MountedWeaponConfig {
	cursorTexture: string;
	cursorScreenPad: { x: number; y: number };
	cursorStart: { spreadDegrees: number; distance: [number, number] };
	overheatPulsePeriod: number;
	cameraLead: { fraction: number; max: number };
	outlineDepthBias: number;
	prompt: { hullLiftPx: number; unhulledTipPx: number };
	dryFireSound: string;
}

const MODULES = import.meta.glob<string>(
	'/content/config/mounted-weapons.yaml',
	{
		query: '?raw',
		import: 'default',
		eager: true,
	},
);

export const MOUNTED_WEAPON_CONFIG = parse(
	Object.values(MODULES)[0],
) as MountedWeaponConfig;
