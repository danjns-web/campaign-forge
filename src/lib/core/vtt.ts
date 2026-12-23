// Virtual tabletop logic: original grid maps, tokens and fog of war.
// No external map art or code is used. All positions are grid cells, not rules.

export const MAP_WIDTH = 8;
export const MAP_HEIGHT = 8;

/** Keep user-supplied backgrounds small enough for localStorage. */
export const MAX_MAP_BACKGROUND_CHARS = 900_000;

/** Undo snapshots are in memory only; a reload starts a fresh stack. */
export const MAP_HISTORY_LIMIT = 40;

export const TOKEN_SOURCES = ['character', 'monster', 'custom', 'manual'] as const;
export type TokenSource = (typeof TOKEN_SOURCES)[number];

/** SRD 5.1 conditions, labels only. The app does not automate their effects. */
export const SRD_CONDITIONS = [
	'Blinded',
	'Charmed',
	'Deafened',
	'Exhaustion',
	'Frightened',
	'Grappled',
	'Incapacitated',
	'Invisible',
	'Paralyzed',
	'Petrified',
	'Poisoned',
	'Prone',
	'Restrained',
	'Stunned',
	'Unconscious'
] as const;
export type SrdCondition = (typeof SRD_CONDITIONS)[number];

export interface Cell {
	x: number;
	y: number;
}

export interface TokenHp {
	current: number;
	max: number;
}

export interface VttToken {
	id: string;
	name: string;
	source: TokenSource;
	/** character id, SRD slug, homebrew id, or null for a manual token */
	refId: string | null;
	x: number;
	y: number;
	/** optional table-side hit points; rules automation stays out of scope */
	hp: TokenHp | null;
	/** SRD condition labels only */
	conditions: SrdCondition[];
}

export interface TokenDraft {
	name: string;
	source: TokenSource;
	refId: string | null;
}

export interface BattleMap {
	id: string;
	name: string;
	/** optional campaign that owns this map; null means a standalone map */
	campaignId: string | null;
	tokens: VttToken[];
	/** cell keys, "x,y", for squares hidden by fog */
	fog: string[];
	/** optional user-supplied raster image, stored as a data URL on this device */
	background: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface MapHistory {
	past: BattleMap[];
	future: BattleMap[];
}

export function isTokenSource(value: unknown): value is TokenSource {
	return typeof value === 'string' && (TOKEN_SOURCES as readonly string[]).includes(value);
}

export function isSrdCondition(value: unknown): value is SrdCondition {
	return typeof value === 'string' && (SRD_CONDITIONS as readonly string[]).includes(value);
}

export function isValidCell(x: number, y: number): boolean {
	return (
		Number.isInteger(x) &&
		Number.isInteger(y) &&
		x >= 0 &&
		x < MAP_WIDTH &&
		y >= 0 &&
		y < MAP_HEIGHT
	);
}

export function cellKey(x: number, y: number): string {
	return `${x},${y}`;
}

export function isFogged(map: BattleMap, x: number, y: number): boolean {
	return isValidCell(x, y) && map.fog.includes(cellKey(x, y));
}

export function createBattleMap(name: string, campaignId: string | null = null): BattleMap {
	const now = new Date().toISOString();
	return {
		id: crypto.randomUUID(),
		name: name.trim() || 'Battle map',
		campaignId,
		tokens: [],
		fog: [],
		background: null,
		createdAt: now,
		updatedAt: now
	};
}

function tokenAt(map: BattleMap, x: number, y: number): VttToken | undefined {
	return map.tokens.find((token) => token.x === x && token.y === y);
}

/** Put a new token in the centre when possible, then the first free square. */
export function firstFreeCell(map: BattleMap): Cell | null {
	const centre = { x: Math.floor(MAP_WIDTH / 2), y: Math.floor(MAP_HEIGHT / 2) };
	if (!tokenAt(map, centre.x, centre.y)) return centre;
	for (let y = 0; y < MAP_HEIGHT; y++) {
		for (let x = 0; x < MAP_WIDTH; x++) {
			if (!tokenAt(map, x, y)) return { x, y };
		}
	}
	return null;
}

/** Add a token, or return the same map when every square is occupied. */
export function addToken(map: BattleMap, draft: TokenDraft): BattleMap {
	const cell = firstFreeCell(map);
	if (!cell) return map;
	const token: VttToken = {
		id: crypto.randomUUID(),
		name: draft.name.trim() || 'Token',
		source: draft.source,
		refId: draft.refId,
		x: cell.x,
		y: cell.y,
		hp: null,
		conditions: []
	};
	return {
		...map,
		tokens: [...map.tokens, token],
		updatedAt: new Date().toISOString()
	};
}

/** Move one token. Out-of-bounds and occupied destinations are left unchanged. */
export function moveToken(map: BattleMap, id: string, x: number, y: number): BattleMap {
	if (!isValidCell(x, y)) return map;
	const token = map.tokens.find((t) => t.id === id);
	if (!token) return map;
	const occupant = tokenAt(map, x, y);
	if (occupant && occupant.id !== id) return map;
	return {
		...map,
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, x, y } : t)),
		updatedAt: new Date().toISOString()
	};
}

export function removeToken(map: BattleMap, id: string): BattleMap {
	return { ...map, tokens: map.tokens.filter((token) => token.id !== id), updatedAt: new Date().toISOString() };
}

function normalizeHp(value: unknown): TokenHp | null {
	if (!value || typeof value !== 'object') return null;
	const hp = value as Partial<TokenHp>;
	if (!Number.isFinite(hp.max) || !Number.isFinite(hp.current)) return null;
	const max = Math.max(1, Math.min(9999, Math.round(hp.max as number)));
	const current = Math.max(0, Math.min(max, Math.round(hp.current as number)));
	return { current, max };
}

/** Set or clear a token's table-side HP. Values are clamped to a sane range. */
export function setTokenHp(map: BattleMap, id: string, hp: TokenHp | null): BattleMap {
	const token = map.tokens.find((t) => t.id === id);
	if (!token) return map;
	const next = hp === null ? null : normalizeHp(hp);
	if (next === null && token.hp === null) return map;
	if (
		next &&
		token.hp &&
		next.current === token.hp.current &&
		next.max === token.hp.max
	) {
		return map;
	}
	return {
		...map,
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, hp: next } : t)),
		updatedAt: new Date().toISOString()
	};
}

/** Replace condition labels, dropping unknown entries and duplicates. */
export function setTokenConditions(
	map: BattleMap,
	id: string,
	conditions: readonly string[]
): BattleMap {
	const token = map.tokens.find((t) => t.id === id);
	if (!token) return map;
	const wanted = new Set(conditions.filter(isSrdCondition));
	const next = SRD_CONDITIONS.filter((condition) => wanted.has(condition));
	if (
		next.length === token.conditions.length &&
		next.every((condition, index) => condition === token.conditions[index])
	) {
		return map;
	}
	return {
		...map,
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, conditions: next } : t)),
		updatedAt: new Date().toISOString()
	};
}

export function toggleTokenCondition(map: BattleMap, id: string, condition: string): BattleMap {
	if (!isSrdCondition(condition)) return map;
	const token = map.tokens.find((t) => t.id === id);
	if (!token) return map;
	const next = token.conditions.includes(condition)
		? token.conditions.filter((c) => c !== condition)
		: [...token.conditions, condition];
	return setTokenConditions(map, id, next);
}

/** Short human label for HP and conditions, used by the token list and aria names. */
export function tokenStatusLabel(token: VttToken): string {
	const parts: string[] = [];
	if (token.hp) parts.push(`HP ${token.hp.current}/${token.hp.max}`);
	if (token.conditions.length) parts.push(token.conditions.join(', '));
	return parts.join(' · ');
}

export function toggleFog(map: BattleMap, x: number, y: number): BattleMap {
	if (!isValidCell(x, y)) return map;
	const key = cellKey(x, y);
	const fog = map.fog.includes(key) ? map.fog.filter((k) => k !== key) : [...map.fog, key];
	return { ...map, fog, updatedAt: new Date().toISOString() };
}

export function setFog(map: BattleMap, x: number, y: number, hidden: boolean): BattleMap {
	if (!isValidCell(x, y)) return map;
	const key = cellKey(x, y);
	const hasFog = map.fog.includes(key);
	if (hidden === hasFog) return map;
	return {
		...map,
		fog: hidden ? [...map.fog, key] : map.fog.filter((k) => k !== key),
		updatedAt: new Date().toISOString()
	};
}

export function revealAll(map: BattleMap): BattleMap {
	return map.fog.length === 0 ? map : { ...map, fog: [], updatedAt: new Date().toISOString() };
}

/** In player view, tokens on fogged squares are hidden too. */
export function visibleTokens(map: BattleMap, playerView = false): VttToken[] {
	return playerView
		? map.tokens.filter((token) => !isFogged(map, token.x, token.y))
		: [...map.tokens];
}

/**
 * Validate and upgrade one saved map. Missing HP/conditions/background fields
 * from v4 maps become safe defaults; malformed maps are rejected.
 */
export function normalizeBattleMap(value: unknown): BattleMap | null {
	if (!value || typeof value !== 'object') return null;
	const map = value as Partial<BattleMap>;
	if (
		typeof map.id !== 'string' ||
		typeof map.name !== 'string' ||
		typeof map.createdAt !== 'string' ||
		typeof map.updatedAt !== 'string' ||
		!Array.isArray(map.tokens) ||
		!Array.isArray(map.fog)
	) {
		return null;
	}
	if (map.campaignId !== null && typeof map.campaignId !== 'string') return null;

	const tokens: VttToken[] = [];
	for (const raw of map.tokens) {
		if (!raw || typeof raw !== 'object') return null;
		const token = raw as Partial<VttToken>;
		if (
			typeof token.id !== 'string' ||
			typeof token.name !== 'string' ||
			!isTokenSource(token.source) ||
			(token.refId !== null && typeof token.refId !== 'string') ||
			!Number.isInteger(token.x) ||
			!Number.isInteger(token.y) ||
			!isValidCell(token.x as number, token.y as number)
		) {
			return null;
		}
		const conditions = Array.isArray(token.conditions)
			? SRD_CONDITIONS.filter((condition) => token.conditions?.includes(condition))
			: [];
		tokens.push({
			id: token.id,
			name: token.name,
			source: token.source,
			refId: token.refId,
			x: token.x as number,
			y: token.y as number,
			hp: normalizeHp(token.hp),
			conditions
		});
	}

	const fog: string[] = [];
	for (const key of map.fog) {
		if (typeof key !== 'string') return null;
		const [xs, ys] = key.split(',');
		const x = Number(xs);
		const y = Number(ys);
		if (!isValidCell(x, y)) return null;
		if (!fog.includes(key)) fog.push(key);
	}

	const background =
		typeof map.background === 'string' &&
		map.background.startsWith('data:image/') &&
		map.background.length <= MAX_MAP_BACKGROUND_CHARS
			? map.background
			: null;

	return {
		id: map.id,
		name: map.name,
		campaignId: map.campaignId ?? null,
		tokens,
		fog,
		background,
		createdAt: map.createdAt,
		updatedAt: map.updatedAt
	};
}

export function emptyMapHistory(): MapHistory {
	return { past: [], future: [] };
}

/** Record the map before a change. A fresh action clears the redo branch. */
export function recordMapChange(history: MapHistory, before: BattleMap): MapHistory {
	return {
		past: [...history.past, before].slice(-MAP_HISTORY_LIMIT),
		future: []
	};
}

/** Step back one map edit; null when there is nothing to undo. */
export function undoMap(
	history: MapHistory,
	current: BattleMap
): { map: BattleMap; history: MapHistory } | null {
	const previous = history.past[history.past.length - 1];
	if (!previous) return null;
	return {
		map: previous,
		history: {
			past: history.past.slice(0, -1),
			future: [current, ...history.future].slice(0, MAP_HISTORY_LIMIT)
		}
	};
}

/** Step forward one map edit; null when there is nothing to redo. */
export function redoMap(
	history: MapHistory,
	current: BattleMap
): { map: BattleMap; history: MapHistory } | null {
	const next = history.future[0];
	if (!next) return null;
	return {
		map: next,
		history: {
			past: [...history.past, current].slice(-MAP_HISTORY_LIMIT),
			future: history.future.slice(1)
		}
	};
}
