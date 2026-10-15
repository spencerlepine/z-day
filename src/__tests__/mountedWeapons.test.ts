import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { servedFile } from '../../content/servedPaths';
import { ITEMS } from '../content/items';
import { itemAndProjectileFrames } from './atlasFrames';
import { MOUNTED_WEAPONS } from '../content/mountedWeapons';
import { Direction } from '../entities/Direction';
import {
	MOUNTED_WEAPON_DEFS,
	MountedWeaponId,
} from '../entities/world/MountedWeaponRegistry';

const REPO_ROOT = join(__dirname, '..', '..');
const DEFS = Object.values(MOUNTED_WEAPONS);
const missingFile = (url: string) =>
	!existsSync(join(REPO_ROOT, servedFile(url)));

/** The raw entries, before the loader drops the empty optionals. */
const YAML_DIR = join(REPO_ROOT, 'content', 'data', 'mounted-weapons');
const MOUNTED_WEAPON_YAML = readdirSync(YAML_DIR)
	.filter((f) => f.endsWith('.yaml') && f !== '_common.yaml')
	.map((file) => ({
		file,
		entries: parse(readFileSync(join(YAML_DIR, file), 'utf8')) as Record<
			string,
			unknown
		>[],
	}));

describe('the mounted weapon registry', () => {
	it('lists exactly the ids of the MountedWeaponId enum', () => {
		expect(Object.keys(MOUNTED_WEAPONS).sort()).toEqual(
			Object.values(MountedWeaponId).sort(),
		);
		expect(DEFS).toHaveLength(20);
	});

	it('is the YAML under content/data/mounted-weapons, keyed by every id', () => {
		for (const id of Object.values(MountedWeaponId))
			expect(MOUNTED_WEAPON_DEFS[id]).toBe(MOUNTED_WEAPONS[id]);
	});

	it('fires only rounds that are items flying a projectile', () => {
		const unknown = DEFS.filter((d) => d.round && !(d.round.ammo in ITEMS));
		expect(unknown.map((d) => `${d.id}: ${d.round?.ammo}`)).toEqual([]);
		// The round's flight and look come from the ammo item's `_projectileId` (content/data/projectiles).
		const grounded = DEFS.filter(
			(d) => d.round && ITEMS[d.round.ammo]?.metadata?._throwType === undefined,
		);
		expect(grounded.map((d) => `${d.id}: ${d.round?.ammo}`)).toEqual([]);
	});

	it('names only sheets, hulls and sounds that are served', () => {
		const missing = DEFS.flatMap((d) =>
			[
				`${d.sprite}idle.json`,
				`${d.sprite}fire.json`,
				...(d.mannedSheet ? [`${d.sprite}manned.json`] : []),
				...(d.floor ? [`${d.sprite}floor.png`] : []),
				...(d.hull ? [d.hull.sprite] : []),
				d.fireSound,
				d.mountSound,
			]
				.filter(missingFile)
				.map((url) => `${d.id}: ${url}`),
		);
		expect(missing).toEqual([]);
	});

	it('flies only tracer sprites that are atlas frames', () => {
		const frames = itemAndProjectileFrames();
		const unknown = DEFS.filter(
			(d) => d.tracerSprite !== undefined && !frames.has(d.tracerSprite),
		);
		expect(unknown.map((d) => `${d.id}: ${d.tracerSprite}`)).toEqual([]);
		expect(DEFS.filter((d) => d.tracerSprite).length).toBe(3);
	});

	it('faces a fixed gun only up, down, left or right', () => {
		const sides: unknown[] = [
			Direction.UP,
			Direction.DOWN,
			Direction.LEFT,
			Direction.RIGHT,
		];
		const bad = DEFS.filter(
			(d) =>
				d._directionFacing !== undefined && !sides.includes(d._directionFacing),
		);
		expect(bad.map((d) => `${d.id}: ${d._directionFacing}`)).toEqual([]);
	});

	// "Does not apply" is the field's own empty value ('' / 0 / null), never another kind's and never a value the
	// game would read as meaning something; anything else must be a real value in range. The loader then drops it.
	it('writes each optional field as its empty value or a real one', () => {
		const positive = (v: unknown) => typeof v === 'number' && v > 0;
		const VALID: Record<string, (v: unknown) => boolean> = {
			hull: (v) => {
				const h = v as { sprite?: unknown; box?: Record<string, unknown> };
				return (
					v === null ||
					(typeof h.sprite === 'string' &&
						Object.keys(h).length === 2 &&
						typeof h.box?.x === 'number' &&
						typeof h.box?.y === 'number' &&
						positive(h.box?.width) &&
						positive(h.box?.height) &&
						Object.keys(h.box).length === 4)
				);
			},
			gunnerCropBottom: (v) => v === 0 || positive(v),
			gunnerLift: (v) => v === 0 || positive(v),
			gunnerOffset: (v) => {
				const o = v as Record<string, unknown>;
				return (
					v === null ||
					(typeof o.x === 'number' &&
						typeof o.y === 'number' &&
						Object.keys(o).length === 2)
				);
			},
			tracerSprite: (v) => typeof v === 'string',
			round: (v) => {
				const r = v as Record<string, unknown>;
				const known = [
					'ammo',
					'throwSpeed',
					'fuseSeconds',
					'count',
					'spacingPx',
				];
				return (
					v === null ||
					(typeof r.ammo === 'string' &&
						positive(r.throwSpeed) &&
						(r.fuseSeconds === undefined || positive(r.fuseSeconds)) &&
						(r.count === undefined ||
							(Number.isInteger(r.count) && (r.count as number) > 1)) &&
						(r.spacingPx === undefined || positive(r.spacingPx)) &&
						Object.keys(r).every((k) => known.includes(k)))
				);
			},
			_directionFacing: (v) =>
				v === '' || ['up', 'down', 'left', 'right'].includes(v as string),
			_coneDegreeSize: (v) => v === 0 || (positive(v) && (v as number) < 360),
			_shakeExplosion: (v) => v === 0 || (positive(v) && (v as number) <= 1),
		};
		const bad = MOUNTED_WEAPON_YAML.flatMap(({ file, entries }) =>
			entries.flatMap((entry) =>
				Object.entries(VALID)
					.filter(([key, valid]) => !(key in entry) || !valid(entry[key]))
					.map(
						([key]) =>
							`${file}[${entry.id}].${key}: ${JSON.stringify(entry[key])}`,
					),
			),
		);
		expect(bad).toEqual([]);
		// ...and none of them reaches a def empty.
		const leaked = DEFS.flatMap((def) =>
			Object.keys(VALID)
				.filter((key) => key in def)
				.filter((key) => {
					const v = (def as unknown as Record<string, unknown>)[key];
					return v === '' || v === 0 || v === null || v === undefined;
				})
				.map((key) => `${def.id}.${key}`),
		);
		expect(leaked).toEqual([]);
	});

	it('shows each gun under its locale name and leaves empty optionals unset', () => {
		for (const def of DEFS) {
			expect(def.name).not.toMatch(/^mounted-weapon\./);
			expect(def).not.toHaveProperty('nameKey');
		}
		const fifty = MOUNTED_WEAPONS[MountedWeaponId.FIFTY_CAL];
		expect(fifty.name).toBe('M2 .50 Cal');
		// `.inf` and the exact 1 / 30 s flash frame.
		expect(fifty.maxRangeTiles).toBe(Infinity);
		expect(fifty.flashFrameDuration).toBe(1 / 30);
		// The one hand-built gun: no deck plate under it.
		expect(fifty.floor).toBe(false);
		for (const key of [
			'hull',
			'round',
			'tracerSprite',
			'_coneDegreeSize',
			'_shakeExplosion',
			'_directionFacing',
		])
			expect(fifty).not.toHaveProperty(key);
	});
});
