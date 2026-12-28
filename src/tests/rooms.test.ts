import { describe, expect, it } from 'vitest';
import {
	applyAssign,
	applyMove,
	applySnapshot,
	assignmentsForRole,
	canMoveToken,
	emptyRoomState,
	fogSafeView,
	parseClientMessage,
	type RoomMapSnapshot,
	type RoomMember
} from '#lib/rooms/protocol.ts';
import { isAllowedRoomOrigin, roomsWorkerOrigin } from '#lib/rooms/origin.ts';
import { callDisplayName, callRoomName, snapshotFromBattleMap } from '#lib/rooms/map.ts';
import { createBattleMap, addToken } from '#lib/core/vtt.ts';

function token(id: string, x: number, y: number, extra: Record<string, unknown> = {}) {
	return { id, name: id, x, y, ...extra };
}

function mapWith(partial: Partial<RoomMapSnapshot> = {}): RoomMapSnapshot {
	return {
		width: 8,
		height: 8,
		tokens: [],
		fog: [],
		drawings: [],
		notes: [],
		...partial
	};
}

const dm: RoomMember = {
	playerId: 'dm-1',
	displayName: 'Dungeon Master',
	role: 'dm',
	status: 'approved'
};

const player: RoomMember = {
	playerId: 'p-1',
	displayName: 'Aria',
	role: 'player',
	status: 'approved'
};

describe('room protocol parsing', () => {
	it('accepts join, approve, reject, snapshot, move, pointer and assign', () => {
		expect(parseClientMessage({ type: 'join', playerKey: 'k1', displayName: 'Aria' })).toEqual({
			type: 'join',
			playerKey: 'k1',
			displayName: 'Aria'
		});
		expect(parseClientMessage({ type: 'approve', playerId: 'p-1' })).toEqual({
			type: 'approve',
			playerId: 'p-1'
		});
		expect(parseClientMessage({ type: 'reject', playerId: 'p-1' })).toEqual({
			type: 'reject',
			playerId: 'p-1'
		});
		expect(parseClientMessage({ type: 'snapshot', map: { width: 8 } })).toEqual({
			type: 'snapshot',
			map: { width: 8 }
		});
		expect(parseClientMessage({ type: 'move', tokenId: 't1', x: 2, y: 3 })).toEqual({
			type: 'move',
			tokenId: 't1',
			x: 2,
			y: 3
		});
		expect(parseClientMessage({ type: 'pointer', x: 1, y: 4 })).toEqual({
			type: 'pointer',
			x: 1,
			y: 4
		});
		expect(parseClientMessage({ type: 'assign', tokenId: 't1', playerId: 'p-1' })).toEqual({
			type: 'assign',
			tokenId: 't1',
			playerId: 'p-1'
		});
	});

	it('rejects unknown or incomplete messages', () => {
		expect(parseClientMessage({ type: 'join', displayName: 'Aria' })).toBeNull();
		expect(parseClientMessage({ type: 'move', tokenId: 't1', x: 1.5, y: 2 })).toBeNull();
		expect(parseClientMessage({ type: 'explode' })).toBeNull();
		expect(parseClientMessage('join')).toBeNull();
	});
});

describe('fog-safe view', () => {
	it('lets the DM see fogged tokens, hidden drawings and hidden notes', () => {
		const map = mapWith({
			fog: ['2,3'],
			tokens: [token('goblin', 2, 3)],
			drawings: [{ id: 'd1', kind: 'rect', hidden: true, x: 0, y: 0, w: 1, h: 1 }],
			notes: [{ id: 'n1', text: 'secret', hidden: true }]
		});
		const view = fogSafeView(map, 'dm');
		expect(view.tokens).toHaveLength(1);
		expect(view.drawings).toHaveLength(1);
		expect(view.notes).toHaveLength(1);
	});

	it('omits a token standing on a fogged square from a player view', () => {
		const map = mapWith({
			fog: ['2,3'],
			tokens: [token('hidden-goblin', 2, 3), token('visible-hero', 1, 1)]
		});
		const view = fogSafeView(map, 'player');
		expect(view.tokens.map((item) => item.id)).toEqual(['visible-hero']);
	});

	it('omits a hidden drawing from a player view', () => {
		const map = mapWith({
			drawings: [
				{ id: 'shown', kind: 'circle', hidden: false, cx: 1, cy: 1, r: 1 },
				{ id: 'secret', kind: 'text', hidden: true, x: 2, y: 2, text: 'trap' }
			]
		});
		const view = fogSafeView(map, 'player');
		expect(view.drawings.map((item) => item.id)).toEqual(['shown']);
	});

	it('omits a hidden token and a hidden note from a player view', () => {
		const map = mapWith({
			tokens: [token('spy', 0, 0, { hidden: true }), token('hero', 1, 0)],
			notes: [
				{ id: 'open', text: 'The door is oak.', hidden: false },
				{ id: 'closed', text: 'The door is trapped.', hidden: true }
			]
		});
		const view = fogSafeView(map, 'player');
		expect(view.tokens.map((item) => item.id)).toEqual(['hero']);
		expect(view.notes.map((item) => item.id)).toEqual(['open']);
	});

	it('does not leak hidden token ids through player assignments', () => {
		const state = emptyRoomState();
		state.map = mapWith({
			fog: ['2,3'],
			tokens: [token('spy', 2, 3), token('hero', 1, 1)]
		});
		state.assignments = { spy: 'p-1', hero: 'p-1' };
		expect(assignmentsForRole(state, 'player')).toEqual({ hero: 'p-1' });
		expect(assignmentsForRole(state, 'dm')).toEqual({ spy: 'p-1', hero: 'p-1' });
	});
});

describe('token ownership', () => {
	it('lets a player move only a token the DM assigned to them', () => {
		const state = emptyRoomState();
		state.map = mapWith({ tokens: [token('hero', 1, 1), token('goblin', 4, 4)] });
		state.assignments = { hero: 'p-1' };

		expect(canMoveToken(state, player, 'hero')).toBe(true);
		expect(canMoveToken(state, player, 'goblin')).toBe(false);
		expect(canMoveToken(state, dm, 'goblin')).toBe(true);

		const moved = applyMove(state, player, { type: 'move', tokenId: 'hero', x: 2, y: 1 });
		expect(moved.ok).toBe(true);
		if (moved.ok) {
			expect(moved.state.map.tokens.find((item) => item.id === 'hero')).toMatchObject({ x: 2, y: 1 });
		}

		const blocked = applyMove(state, player, { type: 'move', tokenId: 'goblin', x: 5, y: 4 });
		expect(blocked.ok).toBe(false);
	});

	it('lets only the DM assign a token', () => {
		const state = emptyRoomState();
		state.map = mapWith({ tokens: [token('hero', 1, 1)] });
		const assigned = applyAssign(state, dm, { type: 'assign', tokenId: 'hero', playerId: 'p-1' });
		expect(assigned.ok).toBe(true);
		if (assigned.ok) expect(assigned.state.assignments.hero).toBe('p-1');

		const refused = applyAssign(state, player, { type: 'assign', tokenId: 'hero', playerId: 'p-1' });
		expect(refused.ok).toBe(false);
	});

	it('lets only the DM replace the map snapshot', () => {
		const state = emptyRoomState();
		const next = mapWith({ tokens: [token('hero', 3, 3)] });
		const saved = applySnapshot(state, dm, { type: 'snapshot', map: next });
		expect(saved.ok).toBe(true);
		if (saved.ok) expect(saved.state.map.tokens).toHaveLength(1);

		const refused = applySnapshot(state, player, { type: 'snapshot', map: next });
		expect(refused.ok).toBe(false);
	});
});

describe('room origins', () => {
	it('allows the deployed app origin and localhost only', () => {
		expect(isAllowedRoomOrigin('https://campaign-forge.danjns.workers.dev')).toBe(true);
		expect(isAllowedRoomOrigin('http://localhost:5173')).toBe(true);
		expect(isAllowedRoomOrigin('http://127.0.0.1:4174')).toBe(true);
		expect(isAllowedRoomOrigin('https://evil.example')).toBe(false);
		expect(isAllowedRoomOrigin(null)).toBe(false);
	});

	it('points local pages at the local rooms Worker', () => {
		expect(roomsWorkerOrigin('127.0.0.1')).toBe('http://127.0.0.1:8788');
		expect(roomsWorkerOrigin('campaign-forge.danjns.workers.dev', 'https:')).toBe(
			'https://campaign-forge-rooms.danjns.workers.dev'
		);
	});
});

describe('room map and call names', () => {
	it('copies size, fog and tokens from a saved battle map', () => {
		let map = createBattleMap('Long hall', null, 12, 10);
		map = addToken(map, { name: 'Scout', source: 'manual', refId: null });
		map = { ...map, fog: ['0,0'] };
		const snapshot = snapshotFromBattleMap(map);
		expect(snapshot.width).toBe(12);
		expect(snapshot.height).toBe(10);
		expect(snapshot.fog).toEqual(['0,0']);
		expect(snapshot.tokens[0]?.name).toBe('Scout');
		expect(snapshot.name).toBe('Long hall');
	});

	it('makes call names that the join check accepts', () => {
		expect(callRoomName('ab12cd34ef56')).toBe('ab12cd34ef56');
		expect(callDisplayName('DM')).toBe('DM');
		expect(callDisplayName('Aria!')).toBe('Aria');
	});
});
