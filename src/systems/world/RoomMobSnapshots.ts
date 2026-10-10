/**
 * RoomMobSnapshots — remembers where a room's mobs were, so stepping out through a door and
 * straight back in puts the same mobs back where they stood instead of re-rolling the room.
 *
 * The snapshot (`globalStore.roomMobs`) is re-taken whenever the live mob count changes (a kill, a
 * wave, a crow flying off), every `ROOM_MOB_SNAPSHOT_TTL` seconds while the player is in the
 * room, and once more on the way out. Entry restores it only while it is younger than the TTL;
 * past that the room rolls fresh. Bosses are not part of it — they have `bossHealth`.
 *
 * Each capture in an indoor room also marks the rooms its doors lead to as adjacent. A room
 * entered while that mark is younger than the TTL is `prewarmed`: its fresh roll arrives already
 * risen, so the enemies are standing there as the player comes down the ladder.
 */
import {
	getWorldClock,
	globalStore,
	ROOM_MOB_SNAPSHOT_TTL,
	type MobSave,
} from '../../state/globalStore';
import type { BatSystem } from '../actors/BatSystem';
import type { CrowSystem } from '../actors/CrowSystem';
import type { DeerSystem } from '../actors/DeerSystem';
import type { DogSystem } from '../actors/DogSystem';
import type { EnemySystem } from '../actors/EnemySystem';
import type { RodentSystem } from '../actors/RodentSystem';
import type { MapSystem } from './MapSystem';

export class RoomMobSnapshots {
	/** Live mob count at the last capture; -1 forces a capture on the next `update`. */
	private lastCount = -1;
	private lastCaptureAt = 0;
	/** World clock at which each room was last a door away from the indoor room being captured. */
	private adjacentAt = new Map<string, number>();

	constructor(
		private mapSystem: MapSystem,
		private enemies: EnemySystem,
		private dogs: DogSystem,
		private rodents: RodentSystem,
		private crows: CrowSystem,
		private bats: BatSystem,
		private deer: DeerSystem,
	) {}

	/** The mobs to repopulate `mapId` from, or null to roll it fresh. Call once per room entry. */
	restoreFor(mapId: string): MobSave[] | null {
		this.lastCount = -1;
		return globalStore.getState().getRoomMobs(mapId);
	}

	/** Whether `mapId` was adjacent to an indoor room the player stood in, within the TTL. */
	isPrewarmed(mapId: string): boolean {
		const at = this.adjacentAt.get(mapId);
		return at !== undefined && getWorldClock() - at < ROOM_MOB_SNAPSHOT_TTL;
	}

	/** Writes the room's current mobs. The door path calls this before tearing the room down. */
	capture(mapId: string) {
		const mobs = [
			...this.enemies.snapshotMobs(),
			...this.dogs.snapshotMobs(),
			...this.rodents.snapshotMobs(),
			...this.crows.snapshotMobs(),
			...this.bats.snapshotMobs(),
			...this.deer.snapshotMobs(),
		];
		globalStore.getState().recordRoomMobs(mapId, mobs);
		this.lastCount = this.liveCount();
		this.lastCaptureAt = getWorldClock();

		const chunk = this.mapSystem.getChunk(mapId);
		if (!chunk?.indoor) return;
		for (const it of chunk.interactables ?? [])
			if (it.destination)
				this.adjacentAt.set(it.destination, this.lastCaptureAt);
	}

	/** Once per gameplay tick, after the actors have stepped. */
	update(mapId: string) {
		if (
			this.liveCount() !== this.lastCount ||
			getWorldClock() - this.lastCaptureAt >= ROOM_MOB_SNAPSHOT_TTL
		) {
			this.capture(mapId);
		}
	}

	private liveCount(): number {
		return (
			this.enemies.getEnemies().length +
			this.dogs.getDogs().length +
			this.rodents.getRodents().length +
			this.crows.getCrows().length +
			this.bats.getBats().length +
			this.deer.getDeer().length
		);
	}
}
