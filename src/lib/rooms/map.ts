/** Convert a local battle map into a room snapshot the live Worker can store. */

import type { BattleMap } from '#lib/core/vtt.ts';
import type { RoomMapSnapshot, RoomToken } from './protocol.ts';

export function snapshotFromBattleMap(map: BattleMap): RoomMapSnapshot {
	return {
		width: map.width,
		height: map.height,
		tokens: map.tokens.map(tokenFromVtt),
		fog: [...map.fog],
		drawings: map.drawings.map((drawing) => ({ ...drawing })),
		notes: [],
		name: map.name,
		gridVisible: map.gridVisible
	};
}

function tokenFromVtt(token: BattleMap['tokens'][number]): RoomToken {
	return {
		id: token.id,
		name: token.name,
		x: token.x,
		y: token.y,
		size: token.size,
		hp: token.hp,
		conditions: [...token.conditions]
	};
}

/** Call room names allow letters, numbers, spaces, hyphens and underscores. */
export function callRoomName(roomId: string): string {
	const cleaned = roomId.replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 63);
	return cleaned || 'room';
}

/** Call display names allow letters, numbers, spaces and simple punctuation. */
export function callDisplayName(name: string): string {
	const cleaned = name
		.replace(/[^A-Za-z0-9 _.'-]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 39);
	return cleaned || 'Player';
}
