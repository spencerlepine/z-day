import { describe, expect, it } from 'vitest';
import { scanSource } from './sourceScan';

/**
 * Build guard: game logic advances only in `runTick`, by `SIM_DT`. Wall-clock time must not leak
 * back in, or a recorder capturing at any speed (or a training run) would see the game run at the
 * wrong rate. Every use of a wall-clock API in `src/` (tests excluded, comments ignored) must be
 * listed below with its exact count and the reason it is safe. A new one fails the build; if it
 * is presentation outside play, audio, or debug, add it here with a reason, otherwise drive it by
 * `dt` from the loop (`PickupLogHUD`, `updateHealPopups`, `TransitionSystem.update`).
 */

/** `typeof setTimeout` (a timer handle's type) is not a use. */
const WALL_CLOCK =
	/(?<!typeof\s+)\b(Date\.now|performance\.now|setTimeout|setInterval|requestAnimationFrame)\b/g;

interface Allowed {
	file: string;
	call: string;
	count: number;
	reason: string;
}

const ALLOWED: Allowed[] = [
	{
		file: 'index.ts',
		call: 'requestAnimationFrame',
		count: 5,
		reason:
			'the browser driver (3: its chain, the first frame, and debug.time.realtime restarting it), and the boot overlay fade-out (2), which is before play',
	},
	{
		file: 'contract/DebugCommands.ts',
		call: 'setTimeout',
		count: 1,
		reason:
			'debug.world.travel yields to the browser so a map fetch can land; ticks still drive the transition',
	},
	{
		file: 'index.ts',
		call: 'setTimeout',
		count: 2,
		reason:
			'removing the loading screen and boot overlay after their fades, before play',
	},
	{
		file: 'index.ts',
		call: 'performance.now',
		count: 4,
		reason:
			'DEBUG_MODE perf stamps and the debug FPS readout fed to renderFrame',
	},
	{
		file: 'components/GamepadInput.ts',
		call: 'requestAnimationFrame',
		count: 2,
		reason: 'polls pads into key events for the pre-game DOM screens only',
	},
	{
		file: 'ui/huds/TouchControlsHUD.ts',
		call: 'requestAnimationFrame',
		count: 2,
		reason: 'turns touches into key events for the pre-game DOM screens only',
	},
	{
		file: 'ui/components/MenuNavigation.ts',
		call: 'setTimeout',
		count: 1,
		reason:
			'cosmetic button-press flash, also on pre-game screens where no tick runs',
	},
	{
		file: 'ui/debug/SoundDebugHUD.ts',
		call: 'setTimeout',
		count: 1,
		reason: 'debug overlay line expiry',
	},
	{
		file: 'ui/components/ConsumeGhost.ts',
		call: 'performance.now',
		count: 2,
		reason:
			'cosmetic consume silhouette: ages a CSS animation, which runs on the wall clock anyway; no gameplay reads it',
	},
	{
		file: 'ui/overlays/BootOverlay.ts',
		call: 'performance.now',
		count: 2,
		reason: 'boot phase timing log, before play',
	},
	{
		file: 'systems/audio/MusicSystem.ts',
		call: 'setTimeout',
		count: 1,
		reason: 'ambient sound scheduling: audio only, and record mode is muted',
	},
	{
		file: 'state/gameStore.ts',
		call: 'Date.now',
		count: 1,
		reason: 'lastSaveTimestamp: the real date shown on the save screen',
	},
	{
		file: 'systems/gameplay/ItemSystem.ts',
		call: 'Date.now',
		count: 1,
		reason: 'id salt for a ground item, unique against a save; not a timer',
	},
	{
		file: 'systems/actors/DogSystem.ts',
		call: 'Date.now',
		count: 1,
		reason:
			'tame date: a cosmetic real-world timestamp and id salt; not a timer',
	},
];

describe('wall-clock guard', () => {
	const found = scanSource(WALL_CLOCK);

	it('finds the uses it is meant to police', () => {
		expect(found.get('index.ts')?.get('requestAnimationFrame')).toBeGreaterThan(
			0,
		);
	});

	it('allows no wall-clock use outside the allowlist', () => {
		const unexpected: string[] = [];
		for (const [file, calls] of found) {
			for (const [call, count] of calls) {
				const allowed = ALLOWED.find((a) => a.file === file && a.call === call);
				if (!allowed || count > allowed.count) {
					unexpected.push(
						`${file}: ${call} ×${count} (allowed ${allowed?.count ?? 0})`,
					);
				}
			}
		}
		expect(
			unexpected,
			'Gameplay must be dt-driven from runTick. If this use is safe, allowlist it with a reason in timing.test.ts',
		).toEqual([]);
	});

	it('has no stale allowlist entries', () => {
		const stale = ALLOWED.filter(
			(a) => (found.get(a.file)?.get(a.call) ?? 0) !== a.count,
		).map(
			(a) =>
				`${a.file}: ${a.call} allowed ×${a.count}, found ×${found.get(a.file)?.get(a.call) ?? 0}`,
		);
		expect(stale).toEqual([]);
	});

	it('gives every entry a reason', () => {
		for (const a of ALLOWED) expect(a.reason.length).toBeGreaterThan(10);
	});
});
