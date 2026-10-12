// Contract test. The ai-mode surface is what tools/ai-player is written against: changing it is a break.
import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { AgentBridge } from '../../contract/AgentBridge';
import { buildHandle, helpText, type CommandSpec } from '../../contract/Api';
import { coreCommands } from '../../contract/CoreCommands';
import { debugCommands } from '../../contract/DebugCommands';
import type { EnemySystem } from '../../systems/actors/EnemySystem';
import { RunMode } from '../../RunMode';

const unused = () => {
	throw new Error('unused');
};

function registry(): CommandSpec[] {
	const bridge = new AgentBridge();
	return [
		...coreCommands({
			bridge,
			ready: async () => {},
			observe: unused,
			tick: unused,
		}),
		...debugCommands({
			bridge,
			tick: unused,
			realtime: { get: () => false, set: () => {} },
			travel: () => {},
			transitionSettled: () => true,
			snapCamera: () => {},
			enemySystem: { getEnemies: () => [] } as unknown as EnemySystem,
			map: () => null,
			internals: {},
		}),
	];
}

/** Every leaf path on a handle, sorted. */
function paths(node: Record<string, unknown>, prefix = ''): string[] {
	return Object.entries(node)
		.flatMap(([key, value]) =>
			typeof value === 'function'
				? [prefix + key]
				: paths(value as Record<string, unknown>, `${prefix}${key}.`),
		)
		.sort();
}

describe('the agent API', () => {
	it('ai mode carries exactly the frozen core and nothing else', () => {
		expect(paths(buildHandle(registry(), RunMode.AI))).toEqual([
			'drainEvents',
			'help',
			'meta',
			'observe',
			'ready',
			'schema',
			'setFrame',
			'tick',
		]);
	});

	it('llm mode carries the core plus debug', () => {
		const all = paths(buildHandle(registry(), RunMode.LLM));
		expect(all).toEqual(
			expect.arrayContaining(['tick', 'setFrame', 'debug.player.teleport']),
		);
		expect(all.filter((p) => !p.startsWith('debug.'))).toEqual(
			paths(buildHandle(registry(), RunMode.AI)),
		);
	});

	it('the default mode carries nothing but help', () => {
		expect(paths(buildHandle(registry(), RunMode.DEFAULT))).toEqual([
			'help',
			'schema',
		]);
	});

	it('every command is documented and every path is unique', () => {
		const specs = registry();
		expect(new Set(specs.map((s) => s.path)).size).toBe(specs.length);
		for (const s of specs) {
			expect(s.summary.length, s.path).toBeGreaterThan(0);
			expect(s.returns.length, s.path).toBeGreaterThan(0);
			for (const a of s.args) expect(a.name.length, s.path).toBeGreaterThan(0);
		}
	});

	it('checks arguments against the declared types', () => {
		const handle = buildHandle(registry(), RunMode.LLM) as {
			debug: { world: { setWeather(w: unknown): void } };
			setFrame(f: unknown): void;
		};
		expect(() => handle.debug.world.setWeather('snow')).toThrow(
			/weather must be 'clear' \| 'rain'/,
		);
		expect(() => handle.setFrame()).toThrow(/frame is required/);
	});

	it('help lists namespaces, then their commands, then one command', () => {
		const specs = registry();
		const top = helpText(specs, RunMode.LLM);
		expect(top).toContain('debug.* —');
		expect(top).toContain('tick(n: integer, options?: object)');
		expect(helpText(specs, RunMode.LLM, 'debug.player')).toContain(
			'debug.player.teleport(x: integer, y: integer)',
		);
		expect(helpText(specs, RunMode.LLM, 'debug.player.teleport')).toContain(
			'returns: snapshot',
		);
		expect(() => helpText(specs, RunMode.LLM, 'nope')).toThrow(/no such/);
	});
});
