/** Live room protocol: join, approval, map snapshot, movement, pointers and fog-safe views. */

export const ROOM_PROTOCOL_VERSION = 1;

export type RoomRole = 'dm' | 'player';
export type MemberStatus = 'pending' | 'approved' | 'rejected';

export interface RoomMember {
	playerId: string;
	displayName: string;
	role: RoomRole;
	status: MemberStatus;
}

export interface RoomToken {
	id: string;
	name: string;
	x: number;
	y: number;
	hidden?: boolean;
	size?: string;
	[key: string]: unknown;
}

export interface RoomDrawing {
	id: string;
	hidden?: boolean;
	[key: string]: unknown;
}

export interface RoomNote {
	id: string;
	hidden?: boolean;
	text?: string;
	[key: string]: unknown;
}

export interface RoomMapSnapshot {
	width: number;
	height: number;
	tokens: RoomToken[];
	fog: string[];
	drawings: RoomDrawing[];
	notes: RoomNote[];
	[key: string]: unknown;
}

export interface RoomState {
	map: RoomMapSnapshot;
	assignments: Record<string, string>;
}

export type JoinMessage = {
	type: 'join';
	playerKey: string;
	displayName: string;
	dmKey?: string;
};

export type ApproveMessage = { type: 'approve'; playerId: string };
export type RejectMessage = { type: 'reject'; playerId: string };
export type SnapshotMessage = { type: 'snapshot'; map: Record<string, unknown> };
export type MoveMessage = { type: 'move'; tokenId: string; x: number; y: number };
export type PointerMessage = { type: 'pointer'; x: number; y: number };
export type AssignMessage = { type: 'assign'; tokenId: string; playerId: string | null };

export type ClientMessage =
	| JoinMessage
	| ApproveMessage
	| RejectMessage
	| SnapshotMessage
	| MoveMessage
	| PointerMessage
	| AssignMessage;

export type ApplyResult = { ok: true; state: RoomState } | { ok: false; error: string };

const TOKEN_SQUARES: Record<string, number> = {
	tiny: 1,
	small: 1,
	medium: 1,
	large: 2,
	huge: 3,
	gargantuan: 4
};

export function emptyMapSnapshot(): RoomMapSnapshot {
	return {
		width: 8,
		height: 8,
		tokens: [],
		fog: [],
		drawings: [],
		notes: []
	};
}

export function emptyRoomState(): RoomState {
	return { map: emptyMapSnapshot(), assignments: {} };
}

export function parseClientMessage(value: unknown): ClientMessage | null {
	if (!isRecord(value) || typeof value.type !== 'string') return null;
	switch (value.type) {
		case 'join': {
			if (!isNonEmptyString(value.playerKey) || !isNonEmptyString(value.displayName)) return null;
			const join: JoinMessage = {
				type: 'join',
				playerKey: value.playerKey.trim(),
				displayName: value.displayName.trim()
			};
			if (typeof value.dmKey === 'string' && value.dmKey.trim()) join.dmKey = value.dmKey.trim();
			return join.displayName ? join : null;
		}
		case 'approve':
			return isNonEmptyString(value.playerId) ? { type: 'approve', playerId: value.playerId } : null;
		case 'reject':
			return isNonEmptyString(value.playerId) ? { type: 'reject', playerId: value.playerId } : null;
		case 'snapshot':
			return isRecord(value.map) ? { type: 'snapshot', map: value.map } : null;
		case 'move':
			return isNonEmptyString(value.tokenId) && isGridCoord(value.x) && isGridCoord(value.y)
				? { type: 'move', tokenId: value.tokenId, x: value.x, y: value.y }
				: null;
		case 'pointer':
			return isGridCoord(value.x) && isGridCoord(value.y)
				? { type: 'pointer', x: value.x, y: value.y }
				: null;
		case 'assign':
			if (!isNonEmptyString(value.tokenId)) return null;
			if (value.playerId === null) return { type: 'assign', tokenId: value.tokenId, playerId: null };
			return isNonEmptyString(value.playerId)
				? { type: 'assign', tokenId: value.tokenId, playerId: value.playerId }
				: null;
		default:
			return null;
	}
}

/** Accept a JSON object and keep unknown fields so later map work can round-trip. */
export function normaliseSnapshot(value: unknown): RoomMapSnapshot | null {
	if (!isRecord(value)) return null;
	const width = isPositiveInt(value.width) ? value.width : 8;
	const height = isPositiveInt(value.height) ? value.height : 8;
	return {
		...value,
		width,
		height,
		tokens: Array.isArray(value.tokens) ? value.tokens.filter(isTokenLike).map(asToken) : [],
		fog: Array.isArray(value.fog) ? value.fog.filter((cell): cell is string => typeof cell === 'string') : [],
		drawings: Array.isArray(value.drawings) ? value.drawings.filter(isDrawingLike).map(asDrawing) : [],
		notes: Array.isArray(value.notes) ? value.notes.filter(isNoteLike).map(asNote) : []
	};
}

/**
 * Pure fog filter. The DM sees the stored snapshot. A player never receives a
 * token on a fogged square, a hidden token, a hidden drawing, or a hidden note.
 */
export function fogSafeView(map: RoomMapSnapshot, role: RoomRole): RoomMapSnapshot {
	if (role === 'dm') {
		return {
			...map,
			tokens: [...map.tokens],
			fog: [...map.fog],
			drawings: [...map.drawings],
			notes: [...map.notes]
		};
	}
	const fogged = new Set(map.fog);
	return {
		...map,
		tokens: map.tokens.filter((token) => !tokenHiddenFromPlayers(token, fogged)),
		fog: [...map.fog],
		drawings: map.drawings.filter((drawing) => drawing.hidden !== true),
		notes: map.notes.filter((note) => note.hidden !== true)
	};
}

export function tokenHiddenFromPlayers(token: RoomToken, fogged: ReadonlySet<string>): boolean {
	if (token.hidden === true) return true;
	return occupiedCells(token).some((cell) => fogged.has(`${cell.x},${cell.y}`));
}

/** Keep ownership metadata usable without revealing hidden token ids. */
export function assignmentsForRole(state: RoomState, role: RoomRole): Record<string, string> {
	if (role === 'dm') return { ...state.assignments };
	const fogged = new Set(state.map.fog);
	const visibleTokenIds = new Set(
		state.map.tokens
			.filter((token) => !tokenHiddenFromPlayers(token, fogged))
			.map((token) => token.id)
	);
	return Object.fromEntries(
		Object.entries(state.assignments).filter(([tokenId]) => visibleTokenIds.has(tokenId))
	);
}

export function canMoveToken(state: RoomState, member: RoomMember, tokenId: string): boolean {
	if (member.status !== 'approved') return false;
	if (!state.map.tokens.some((token) => token.id === tokenId)) return false;
	if (member.role === 'dm') return true;
	return state.assignments[tokenId] === member.playerId;
}

export function applyMove(state: RoomState, member: RoomMember, message: MoveMessage): ApplyResult {
	if (!canMoveToken(state, member, message.tokenId)) {
		return { ok: false, error: 'You can only move a token assigned to you.' };
	}
	if (message.x < 0 || message.y < 0 || message.x >= state.map.width || message.y >= state.map.height) {
		return { ok: false, error: 'That square is off the map.' };
	}
	return {
		ok: true,
		state: {
			...state,
			map: {
				...state.map,
				tokens: state.map.tokens.map((token) =>
					token.id === message.tokenId ? { ...token, x: message.x, y: message.y } : token
				)
			}
		}
	};
}

export function applyAssign(state: RoomState, member: RoomMember, message: AssignMessage): ApplyResult {
	if (member.role !== 'dm' || member.status !== 'approved') {
		return { ok: false, error: 'Only the DM can assign tokens.' };
	}
	if (!state.map.tokens.some((token) => token.id === message.tokenId)) {
		return { ok: false, error: 'That token is not on the map.' };
	}
	const assignments = { ...state.assignments };
	if (message.playerId === null) delete assignments[message.tokenId];
	else assignments[message.tokenId] = message.playerId;
	return { ok: true, state: { ...state, assignments } };
}

export function applySnapshot(state: RoomState, member: RoomMember, message: SnapshotMessage): ApplyResult {
	if (member.role !== 'dm' || member.status !== 'approved') {
		return { ok: false, error: 'Only the DM can replace the map snapshot.' };
	}
	const map = normaliseSnapshot(message.map);
	if (!map) return { ok: false, error: 'The map snapshot must be a JSON object.' };
	const tokenIds = new Set(map.tokens.map((token) => token.id));
	const assignments: Record<string, string> = {};
	for (const [tokenId, playerId] of Object.entries(state.assignments)) {
		if (tokenIds.has(tokenId)) assignments[tokenId] = playerId;
	}
	return { ok: true, state: { map, assignments } };
}

export function occupiedCells(token: RoomToken): Array<{ x: number; y: number }> {
	const span = typeof token.size === 'string' ? (TOKEN_SQUARES[token.size] ?? 1) : 1;
	const cells: Array<{ x: number; y: number }> = [];
	for (let dy = 0; dy < span; dy += 1) {
		for (let dx = 0; dx < span; dx += 1) {
			cells.push({ x: token.x + dx, y: token.y + dy });
		}
	}
	return cells;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

function isGridCoord(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value);
}

function isPositiveInt(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isTokenLike(value: unknown): value is Record<string, unknown> {
	return isRecord(value) && isNonEmptyString(value.id) && isGridCoord(value.x) && isGridCoord(value.y);
}

function asToken(value: Record<string, unknown>): RoomToken {
	return {
		...value,
		id: String(value.id),
		name: typeof value.name === 'string' && value.name.trim() ? value.name : String(value.id),
		x: value.x as number,
		y: value.y as number,
		hidden: value.hidden === true
	};
}

function isDrawingLike(value: unknown): value is Record<string, unknown> {
	return isRecord(value) && isNonEmptyString(value.id);
}

function asDrawing(value: Record<string, unknown>): RoomDrawing {
	return { ...value, id: String(value.id), hidden: value.hidden === true };
}

function isNoteLike(value: unknown): value is Record<string, unknown> {
	return isRecord(value) && isNonEmptyString(value.id);
}

function asNote(value: Record<string, unknown>): RoomNote {
	return {
		...value,
		id: String(value.id),
		hidden: value.hidden === true,
		text: typeof value.text === 'string' ? value.text : undefined
	};
}
