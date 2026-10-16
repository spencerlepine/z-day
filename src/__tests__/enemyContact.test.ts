import { describe, it, expect } from 'vitest';
import { Container } from 'pixi.js';
import { Camera } from '../components/Camera';
import { CollisionWorld } from '../components/CollisionWorld';
import { TILE_SIZE } from '../constants';
import {
	AbilityKind,
	defaultMeleeAbility,
} from '../entities/actors/EnemyAbilities';
import { Enemy, EnemyState } from '../entities/actors/Enemy';
import { ENEMY_TYPES } from '../content/enemies';
import { ENEMY_AI_CONFIG } from '../entities/actors/EnemyTypes';
import { passiveMobsById } from '../content/passiveMobs';
import type { DogTypeDef } from '../entities/actors/DogTypes';

const DOG_TYPES = passiveMobsById<DogTypeDef>('dog');
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { EnemySystem } from '../systems/actors/EnemySystem';
import type { AnimationSystem } from '../systems/render/AnimationSystem';
import type { MapSystem } from '../systems/world/MapSystem';
import type { SoundSystem } from '../systems/audio/SoundSystem';

/**
 * The centre-to-centre distance between two bodies parked corner to corner with `gap` px of
 * daylight on both axes — the furthest apart two touching hitboxes can be. A contact attack
 * must reach at least this far or the attacker can park against its target unable to hit it.
 */
function cornerContactDistance(
	a: { hitboxW: number; hitboxH: number },
	b: { hitboxW: number; hitboxH: number },
	gap: number,
): number {
	return Math.hypot(
		(a.hitboxW + b.hitboxW) / 2 + gap,
		(a.hitboxH + b.hitboxH) / 2 + gap,
	);
}

describe('chase parks at contact, and every contact attack still reaches from there', () => {
	it('every melee ability of every enemy type reaches the player from a corner contact', () => {
		for (const [name, def] of Object.entries(ENEMY_TYPES)) {
			const abilities =
				def.abilities ??
				defaultMeleeAbility(def.stats, ENEMY_AI_CONFIG.attackWindup);
			const worst = cornerContactDistance(
				def.stats,
				PLAYER_STATS,
				ENEMY_AI_CONFIG.contactGapPx,
			);
			for (const ability of abilities) {
				if (ability.kind !== AbilityKind.MELEE) continue;
				expect(
					ability.rangeTiles * TILE_SIZE,
					`${name}.${ability.id} reaches ${ability.rangeTiles * TILE_SIZE}px but parks up to ${worst.toFixed(1)}px away`,
				).toBeGreaterThanOrEqual(worst);
			}
		}
	});

	it('every dog breed can bite every ordinary zombie it parks against', () => {
		for (const [breed, dog] of Object.entries(DOG_TYPES)) {
			for (const [name, def] of Object.entries(ENEMY_TYPES)) {
				if (def.boss) continue; // The dog flees a boss rather than fighting it.
				const worst = cornerContactDistance(
					dog.stats,
					def.stats,
					dog.stats.biteGapPx,
				);
				expect(
					dog.stats.attackReachRadius * TILE_SIZE,
					`${breed} vs ${name}: reach ${dog.stats.attackReachRadius * TILE_SIZE}px, parks up to ${worst.toFixed(1)}px away`,
				).toBeGreaterThanOrEqual(worst);
			}
		}
	});
});

/** An EnemySystem over stubs — `alertEnemy` touches none of the injected systems but the sounds. */
function systemWithStubs(): { system: EnemySystem; sounds: string[] } {
	const sounds: string[] = [];
	const soundSystem = {
		playAt: (path: string) => {
			sounds.push(path);
		},
		playAtOnce: (path: string) => {
			sounds.push(path);
		},
		play: (path: string) => {
			sounds.push(path);
		},
	} as unknown as SoundSystem;
	const mapSystem = {} as MapSystem;
	const system = new EnemySystem(
		{} as AnimationSystem,
		mapSystem,
		new CollisionWorld(mapSystem),
		new Camera(320, 180),
		soundSystem,
		new Container(),
		new Container(),
	);
	return { system, sounds };
}

function enemyIn(state: EnemyState): Enemy {
	const enemy = new Enemy(
		'e',
		'walker-zombie',
		ENEMY_TYPES['walker-zombie'],
		64,
		64,
	);
	enemy.state = state;
	return enemy;
}

describe('EnemySystem.alertEnemy', () => {
	it('is a no-op on a DORMANT or SPAWNING enemy', () => {
		const { system, sounds } = systemWithStubs();
		for (const state of [EnemyState.DORMANT, EnemyState.SPAWNING]) {
			const enemy = enemyIn(state);
			system.alertEnemy(enemy);
			expect(enemy.state).toBe(state);
		}
		expect(sounds).toEqual([]);
	});

	it('puts an unaware enemy into CHASE with the spotted feedback and a seeded repath clock', () => {
		const { system, sounds } = systemWithStubs();
		const enemy = enemyIn(EnemyState.IDLE);
		enemy.chaseWithoutAttackTimer = 3;
		system.alertEnemy(enemy);
		expect(enemy.state).toBe(EnemyState.CHASE);
		expect(enemy.chaseWithoutAttackTimer).toBe(0);
		expect(enemy.alertIconTimer).toBeGreaterThan(0);
		expect(sounds.length).toBe(1);
		// A random phase inside the interval, not zero — a blast alerts a group on one frame.
		expect(enemy.pathTimer).toBeGreaterThanOrEqual(0);
		expect(enemy.pathTimer).toBeLessThanOrEqual(
			ENEMY_AI_CONFIG.pathing.pathRecalcInterval,
		);
	});

	it('leaves an enemy already chasing or attacking alone', () => {
		const { system, sounds } = systemWithStubs();
		for (const state of [EnemyState.CHASE, EnemyState.ATTACK]) {
			const enemy = enemyIn(state);
			enemy.chaseWithoutAttackTimer = 3;
			system.alertEnemy(enemy);
			expect(enemy.state).toBe(state);
			expect(enemy.chaseWithoutAttackTimer).toBe(3);
		}
		expect(sounds).toEqual([]);
	});
});
