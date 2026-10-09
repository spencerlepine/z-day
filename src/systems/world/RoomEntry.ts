/**
 * RoomEntry — the one call every map entry makes (boot, resume, a door, a debug teleport): reports
 * the AI contract's `room_entered`, then marks the map visited. `first_visit` is read before the
 * mark, so it is true exactly once per map per save.
 */
import { ContractEventType, emit } from '../../contract/Events';
import { gameStore } from '../../state/gameStore';

export function enterRoom(mapId: string) {
	const state = gameStore.getState();
	emit(ContractEventType.ROOM_ENTERED, {
		room_id: mapId,
		first_visit: !state.isLocationVisited(mapId),
	});
	state.markLocationVisited(mapId);
}
