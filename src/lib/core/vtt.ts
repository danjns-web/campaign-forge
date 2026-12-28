// Virtual tabletop logic: original grid maps, tokens, fog of war and drawings.
// No external map art or code is used. Positions are grid cells unless noted.

export const DEFAULT_MAP_WIDTH = 8;
export const DEFAULT_MAP_HEIGHT = 8;
/** Kept so older tests and callers still see the original default size. */
export const MAP_WIDTH = DEFAULT_MAP_WIDTH;
export const MAP_HEIGHT = DEFAULT_MAP_HEIGHT;

export const MIN_MAP_SIZE = 4;
export const MAX_MAP_SIZE = 60;
export const FEET_PER_SQUARE = 5;
export const MAP_SCHEMA_VERSION = 2;
export const DEFAULT_CELL_PX = 48;

/** Keep user-supplied backgrounds small enough for localStorage. */
export const MAX_MAP_BACKGROUND_CHARS = 900_000;
/** Token portraits are resized in the browser and stored on this device. */
export const MAX_TOKEN_IMAGE_CHARS = 80_000;
export const MAX_DRAWINGS = 250;
export const MAX_FREEHAND_POINTS = 1_200;
export const MAX_DRAWING_TEXT = 80;

/** Undo snapshots are in memory only; a reload starts a fresh stack. */
export const MAP_HISTORY_LIMIT = 40;

export const TOKEN_SOURCES = ['character', 'monster', 'custom', 'manual'] as const;
export type TokenSource = (typeof TOKEN_SOURCES)[number];

export const TOKEN_SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const;
export type TokenSize = (typeof TOKEN_SIZES)[number];

export const DRAWING_KINDS = ['freehand', 'rect', 'circle', 'text', 'ruler'] as const;
export type DrawingKind = (typeof DRAWING_KINDS)[number];

export const DRAWING_COLOURS = ['#d9a648', '#f1ead9', '#c8524a', '#8fb573', '#7aa2d6'] as const;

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

export interface Point {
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
	size: TokenSize;
	/** optional user-supplied portrait, stored as a data URL on this device */
	image: string | null;
}

export interface TokenDraft {
	name: string;
	source: TokenSource;
	refId: string | null;
	size?: TokenSize;
}

export interface FreehandDrawing {
	id: string;
	kind: 'freehand';
	color: string;
	hidden: boolean;
	width: number;
	points: Point[];
}

export interface RectDrawing {
	id: string;
	kind: 'rect';
	color: string;
	hidden: boolean;
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface CircleDrawing {
	id: string;
	kind: 'circle';
	color: string;
	hidden: boolean;
	cx: number;
	cy: number;
	r: number;
}

export interface TextDrawing {
	id: string;
	kind: 'text';
	color: string;
	hidden: boolean;
	x: number;
	y: number;
	text: string;
}

export interface RulerDrawing {
	id: string;
	kind: 'ruler';
	color: string;
	hidden: boolean;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export type MapDrawing =
	| FreehandDrawing
	| RectDrawing
	| CircleDrawing
	| TextDrawing
	| RulerDrawing;

export interface BattleMap {
	id: string;
	name: string;
	/** optional campaign that owns this map; null means a standalone map */
	campaignId: string | null;
	schemaVersion: number;
	width: number;
	height: number;
	tokens: VttToken[];
	/** cell keys, "x,y", for squares hidden by fog */
	fog: string[];
	drawings: MapDrawing[];
	/** optional user-supplied raster image, stored as a data URL on this device */
	background: string | null;
	gridVisible: boolean;
	/**
	 * Image pixels that make one grid square. 0 means fit the image to the map.
	 * Used so a printed grid on the upload can line up with the app grid.
	 */
	bgSquareSize: number;
	/** Background shift in grid squares; fractions are allowed. */
	bgOffsetX: number;
	bgOffsetY: number;
	createdAt: string;
	updatedAt: string;
}

export interface MapHistory {
	past: BattleMap[];
	future: BattleMap[];
}

export interface ResizeLoss {
	tokens: VttToken[];
	fog: string[];
	drawings: MapDrawing[];
}

export function isTokenSource(value: unknown): value is TokenSource {
	return typeof value === 'string' && (TOKEN_SOURCES as readonly string[]).includes(value);
}

export function isTokenSize(value: unknown): value is TokenSize {
	return typeof value === 'string' && (TOKEN_SIZES as readonly string[]).includes(value);
}

export function isSrdCondition(value: unknown): value is SrdCondition {
	return typeof value === 'string' && (SRD_CONDITIONS as readonly string[]).includes(value);
}

export function isDrawingKind(value: unknown): value is DrawingKind {
	return typeof value === 'string' && (DRAWING_KINDS as readonly string[]).includes(value);
}

export function clampMapSize(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_MAP_WIDTH;
	return Math.max(MIN_MAP_SIZE, Math.min(MAX_MAP_SIZE, Math.round(value)));
}

/** Squares occupied on each side. Tiny tokens still take one square. */
export function tokenFootprint(size: TokenSize): number {
	if (size === 'large') return 2;
	if (size === 'huge') return 3;
	if (size === 'gargantuan') return 4;
	return 1;
}

/** Visual size in squares, including the half-square tiny token. */
export function tokenDrawSquares(size: TokenSize): number {
	if (size === 'tiny') return 0.5;
	return tokenFootprint(size);
}

export function isValidCell(
	x: number,
	y: number,
	width: number = DEFAULT_MAP_WIDTH,
	height: number = DEFAULT_MAP_HEIGHT
): boolean {
	return (
		Number.isInteger(x) &&
		Number.isInteger(y) &&
		x >= 0 &&
		x < width &&
		y >= 0 &&
		y < height
	);
}

export function isCellOnMap(map: BattleMap, x: number, y: number): boolean {
	return isValidCell(x, y, map.width, map.height);
}

export function cellKey(x: number, y: number): string {
	return `${x},${y}`;
}

export function parseCellKey(key: string): Cell | null {
	const [xs, ys] = key.split(',');
	const x = Number(xs);
	const y = Number(ys);
	if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
	return { x, y };
}

export function isFogged(map: BattleMap, x: number, y: number): boolean {
	return isCellOnMap(map, x, y) && map.fog.includes(cellKey(x, y));
}

export function tokenCells(token: Pick<VttToken, 'x' | 'y' | 'size'>): Cell[] {
	const span = tokenFootprint(token.size);
	const cells: Cell[] = [];
	for (let dy = 0; dy < span; dy++) {
		for (let dx = 0; dx < span; dx++) cells.push({ x: token.x + dx, y: token.y + dy });
	}
	return cells;
}

export function tokenOccupies(token: Pick<VttToken, 'x' | 'y' | 'size'>, x: number, y: number): boolean {
	const span = tokenFootprint(token.size);
	return x >= token.x && y >= token.y && x < token.x + span && y < token.y + span;
}

export function tokenFitsOnMap(
	map: Pick<BattleMap, 'width' | 'height'>,
	token: Pick<VttToken, 'x' | 'y' | 'size'>
): boolean {
	const span = tokenFootprint(token.size);
	return token.x >= 0 && token.y >= 0 && token.x + span <= map.width && token.y + span <= map.height;
}

export function tokenAt(map: BattleMap, x: number, y: number): VttToken | undefined {
	return map.tokens.find((token) => tokenOccupies(token, x, y));
}

export function tokensOverlap(
	a: Pick<VttToken, 'x' | 'y' | 'size'>,
	b: Pick<VttToken, 'x' | 'y' | 'size'>
): boolean {
	return tokenCells(a).some((cell) => tokenOccupies(b, cell.x, cell.y));
}

export function canPlaceToken(
	map: BattleMap,
	token: Pick<VttToken, 'id' | 'x' | 'y' | 'size'>,
	x: number,
	y: number
): boolean {
	const next = { ...token, x, y };
	if (!tokenFitsOnMap(map, next)) return false;
	return map.tokens.every((other) => other.id === token.id || !tokensOverlap(next, other));
}

export function createBattleMap(
	name: string,
	campaignId: string | null = null,
	width: number = DEFAULT_MAP_WIDTH,
	height: number = DEFAULT_MAP_HEIGHT
): BattleMap {
	const now = new Date().toISOString();
	return {
		id: crypto.randomUUID(),
		name: name.trim() || 'Battle map',
		campaignId,
		schemaVersion: MAP_SCHEMA_VERSION,
		width: clampMapSize(width),
		height: clampMapSize(height),
		tokens: [],
		fog: [],
		drawings: [],
		background: null,
		gridVisible: true,
		bgSquareSize: 0,
		bgOffsetX: 0,
		bgOffsetY: 0,
		createdAt: now,
		updatedAt: now
	};
}

function stamp(map: BattleMap, patch: Partial<BattleMap>): BattleMap {
	return { ...map, ...patch, updatedAt: new Date().toISOString() };
}

/** Put a new token in the centre when possible, then the first free origin. */
export function firstFreeCell(map: BattleMap, size: TokenSize = 'medium'): Cell | null {
	const probe = { id: '', x: 0, y: 0, size };
	const centre = {
		x: Math.floor(map.width / 2),
		y: Math.floor(map.height / 2)
	};
	if (canPlaceToken(map, probe, centre.x, centre.y)) return centre;
	for (let y = 0; y < map.height; y++) {
		for (let x = 0; x < map.width; x++) {
			if (canPlaceToken(map, probe, x, y)) return { x, y };
		}
	}
	return null;
}

function blankToken(draft: TokenDraft, cell: Cell): VttToken {
	return {
		id: crypto.randomUUID(),
		name: draft.name.trim() || 'Token',
		source: draft.source,
		refId: draft.refId,
		x: cell.x,
		y: cell.y,
		hp: null,
		conditions: [],
		size: draft.size && isTokenSize(draft.size) ? draft.size : 'medium',
		image: null
	};
}

/** Add a token, or return the same map when no footprint fits. */
export function addToken(map: BattleMap, draft: TokenDraft): BattleMap {
	const size = draft.size && isTokenSize(draft.size) ? draft.size : 'medium';
	const cell = firstFreeCell(map, size);
	if (!cell) return map;
	return stamp(map, { tokens: [...map.tokens, blankToken({ ...draft, size }, cell)] });
}

/** Move one token. Out-of-bounds and overlapping destinations are left unchanged. */
export function moveToken(map: BattleMap, id: string, x: number, y: number): BattleMap {
	const token = map.tokens.find((t) => t.id === id);
	if (!token) return map;
	if (token.x === x && token.y === y) return map;
	if (!canPlaceToken(map, token, x, y)) return map;
	return stamp(map, {
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, x, y } : t))
	});
}

export function removeToken(map: BattleMap, id: string): BattleMap {
	if (!map.tokens.some((token) => token.id === id)) return map;
	return stamp(map, { tokens: map.tokens.filter((token) => token.id !== id) });
}

export function setTokenSize(map: BattleMap, id: string, size: TokenSize): BattleMap {
	if (!isTokenSize(size)) return map;
	const token = map.tokens.find((t) => t.id === id);
	if (!token || token.size === size) return map;
	const next = { ...token, size };
	if (!canPlaceToken(map, next, token.x, token.y)) return map;
	return stamp(map, {
		tokens: map.tokens.map((t) => (t.id === id ? next : t))
	});
}

function normalizeImage(value: unknown, maxChars: number): string | null {
	return typeof value === 'string' && value.startsWith('data:image/') && value.length <= maxChars
		? value
		: null;
}

export function setTokenImage(map: BattleMap, id: string, image: string | null): BattleMap {
	const token = map.tokens.find((t) => t.id === id);
	if (!token) return map;
	const next = image === null ? null : normalizeImage(image, MAX_TOKEN_IMAGE_CHARS);
	if (image !== null && next === null) return map;
	if (token.image === next) return map;
	return stamp(map, {
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, image: next } : t))
	});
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
	if (next && token.hp && next.current === token.hp.current && next.max === token.hp.max) {
		return map;
	}
	return stamp(map, {
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, hp: next } : t))
	});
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
	return stamp(map, {
		tokens: map.tokens.map((t) => (t.id === id ? { ...t, conditions: next } : t))
	});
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
	if (!isCellOnMap(map, x, y)) return map;
	const key = cellKey(x, y);
	const fog = map.fog.includes(key) ? map.fog.filter((k) => k !== key) : [...map.fog, key];
	return stamp(map, { fog });
}

export function setFog(map: BattleMap, x: number, y: number, hidden: boolean): BattleMap {
	if (!isCellOnMap(map, x, y)) return map;
	const key = cellKey(x, y);
	const hasFog = map.fog.includes(key);
	if (hidden === hasFog) return map;
	return stamp(map, {
		fog: hidden ? [...map.fog, key] : map.fog.filter((k) => k !== key)
	});
}

export function paintFog(map: BattleMap, cells: readonly Cell[], hidden: boolean): BattleMap {
	const fog = new Set(map.fog);
	let changed = false;
	for (const cell of cells) {
		if (!isCellOnMap(map, cell.x, cell.y)) continue;
		const key = cellKey(cell.x, cell.y);
		if (hidden) {
			if (!fog.has(key)) {
				fog.add(key);
				changed = true;
			}
		} else if (fog.delete(key)) {
			changed = true;
		}
	}
	return changed ? stamp(map, { fog: [...fog] }) : map;
}

export function fogRectangle(
	map: BattleMap,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	hidden: boolean
): BattleMap {
	const left = Math.min(x0, x1);
	const right = Math.max(x0, x1);
	const top = Math.min(y0, y1);
	const bottom = Math.max(y0, y1);
	const cells: Cell[] = [];
	for (let y = top; y <= bottom; y++) {
		for (let x = left; x <= right; x++) cells.push({ x, y });
	}
	return paintFog(map, cells, hidden);
}

export function revealAll(map: BattleMap): BattleMap {
	return map.fog.length === 0 ? map : stamp(map, { fog: [] });
}

export function tokenHiddenFromPlayers(map: BattleMap, token: VttToken): boolean {
	return tokenCells(token).some((cell) => isFogged(map, cell.x, cell.y));
}

/** In player view, tokens on fogged squares are hidden too. */
export function visibleTokens(map: BattleMap, playerView = false): VttToken[] {
	return playerView ? map.tokens.filter((token) => !tokenHiddenFromPlayers(map, token)) : [...map.tokens];
}

export function visibleDrawings(map: BattleMap, playerView = false): MapDrawing[] {
	return playerView ? map.drawings.filter((drawing) => !drawing.hidden) : [...map.drawings];
}

export function rulerFeet(x1: number, y1: number, x2: number, y2: number): number {
	return Math.round(Math.hypot(x2 - x1, y2 - y1) * FEET_PER_SQUARE);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function isColour(value: unknown): value is string {
	return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function normalizePoint(value: unknown): Point | null {
	if (!value || typeof value !== 'object') return null;
	const point = value as Partial<Point>;
	if (!isFiniteNumber(point.x) || !isFiniteNumber(point.y)) return null;
	return { x: point.x, y: point.y };
}

export function normalizeDrawing(value: unknown): MapDrawing | null {
	if (!value || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	if (typeof raw.id !== 'string' || !isDrawingKind(raw.kind) || !isColour(raw.color)) return null;
	const hidden = raw.hidden === true;
	if (raw.kind === 'freehand') {
		if (!Array.isArray(raw.points) || raw.points.length < 2) return null;
		const points: Point[] = [];
		for (const item of raw.points.slice(0, MAX_FREEHAND_POINTS)) {
			const point = normalizePoint(item);
			if (!point) return null;
			points.push(point);
		}
		const width = isFiniteNumber(raw.width) ? Math.max(0.04, Math.min(1.5, raw.width)) : 0.12;
		return { id: raw.id, kind: 'freehand', color: raw.color, hidden, width, points };
	}
	if (raw.kind === 'rect') {
		if (![raw.x, raw.y, raw.w, raw.h].every(isFiniteNumber)) return null;
		return {
			id: raw.id,
			kind: 'rect',
			color: raw.color,
			hidden,
			x: raw.x as number,
			y: raw.y as number,
			w: raw.w as number,
			h: raw.h as number
		};
	}
	if (raw.kind === 'circle') {
		if (![raw.cx, raw.cy, raw.r].every(isFiniteNumber) || (raw.r as number) <= 0) return null;
		return {
			id: raw.id,
			kind: 'circle',
			color: raw.color,
			hidden,
			cx: raw.cx as number,
			cy: raw.cy as number,
			r: raw.r as number
		};
	}
	if (raw.kind === 'text') {
		if (!isFiniteNumber(raw.x) || !isFiniteNumber(raw.y) || typeof raw.text !== 'string') return null;
		const text = raw.text.trim().slice(0, MAX_DRAWING_TEXT);
		if (!text) return null;
		return { id: raw.id, kind: 'text', color: raw.color, hidden, x: raw.x, y: raw.y, text };
	}
	if (![raw.x1, raw.y1, raw.x2, raw.y2].every(isFiniteNumber)) return null;
	return {
		id: raw.id,
		kind: 'ruler',
		color: raw.color,
		hidden,
		x1: raw.x1 as number,
		y1: raw.y1 as number,
		x2: raw.x2 as number,
		y2: raw.y2 as number
	};
}

export function addDrawing(map: BattleMap, drawing: MapDrawing): BattleMap {
	const next = normalizeDrawing(drawing);
	if (!next || map.drawings.length >= MAX_DRAWINGS) return map;
	return stamp(map, { drawings: [...map.drawings, next] });
}

export function removeDrawing(map: BattleMap, id: string): BattleMap {
	if (!map.drawings.some((drawing) => drawing.id === id)) return map;
	return stamp(map, { drawings: map.drawings.filter((drawing) => drawing.id !== id) });
}

export function setDrawingHidden(map: BattleMap, id: string, hidden: boolean): BattleMap {
	const drawing = map.drawings.find((item) => item.id === id);
	if (!drawing || drawing.hidden === hidden) return map;
	return stamp(map, {
		drawings: map.drawings.map((item) => (item.id === id ? { ...item, hidden } : item))
	});
}

function drawingPoints(drawing: MapDrawing): Point[] {
	if (drawing.kind === 'freehand') return drawing.points;
	if (drawing.kind === 'rect') {
		return [
			{ x: drawing.x, y: drawing.y },
			{ x: drawing.x + drawing.w, y: drawing.y + drawing.h }
		];
	}
	if (drawing.kind === 'circle') {
		return [
			{ x: drawing.cx - drawing.r, y: drawing.cy - drawing.r },
			{ x: drawing.cx + drawing.r, y: drawing.cy + drawing.r }
		];
	}
	if (drawing.kind === 'text') return [{ x: drawing.x, y: drawing.y }];
	return [
		{ x: drawing.x1, y: drawing.y1 },
		{ x: drawing.x2, y: drawing.y2 }
	];
}

function drawingHitsPoint(drawing: MapDrawing, x: number, y: number, radius: number): boolean {
	if (drawing.kind === 'freehand') {
		return drawing.points.some((point) => Math.hypot(point.x - x, point.y - y) <= radius + drawing.width);
	}
	if (drawing.kind === 'rect') {
		const left = Math.min(drawing.x, drawing.x + drawing.w) - radius;
		const right = Math.max(drawing.x, drawing.x + drawing.w) + radius;
		const top = Math.min(drawing.y, drawing.y + drawing.h) - radius;
		const bottom = Math.max(drawing.y, drawing.y + drawing.h) + radius;
		return x >= left && x <= right && y >= top && y <= bottom;
	}
	if (drawing.kind === 'circle') {
		return Math.abs(Math.hypot(x - drawing.cx, y - drawing.cy) - drawing.r) <= radius + 0.2;
	}
	if (drawing.kind === 'text') {
		return Math.hypot(x - drawing.x, y - drawing.y) <= radius + 0.6;
	}
	const dx = drawing.x2 - drawing.x1;
	const dy = drawing.y2 - drawing.y1;
	const len2 = dx * dx + dy * dy;
	const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - drawing.x1) * dx + (y - drawing.y1) * dy) / len2));
	return Math.hypot(x - (drawing.x1 + t * dx), y - (drawing.y1 + t * dy)) <= radius;
}

export function drawingAt(map: BattleMap, x: number, y: number, radius = 0.35): MapDrawing | null {
	for (let i = map.drawings.length - 1; i >= 0; i--) {
		if (drawingHitsPoint(map.drawings[i], x, y, radius)) return map.drawings[i];
	}
	return null;
}

export function eraseDrawingsAt(map: BattleMap, x: number, y: number, radius = 0.4): BattleMap {
	const hit = drawingAt(map, x, y, radius);
	return hit ? removeDrawing(map, hit.id) : map;
}

function drawingFullyOutside(drawing: MapDrawing, width: number, height: number): boolean {
	return drawingPoints(drawing).every((point) => point.x < 0 || point.y < 0 || point.x > width || point.y > height);
}

export function resizeLoss(map: BattleMap, width: number, height: number): ResizeLoss {
	const nextW = clampMapSize(width);
	const nextH = clampMapSize(height);
	return {
		tokens: map.tokens.filter((token) => !tokenFitsOnMap({ width: nextW, height: nextH }, token)),
		fog: map.fog.filter((key) => {
			const cell = parseCellKey(key);
			return !cell || !isValidCell(cell.x, cell.y, nextW, nextH);
		}),
		drawings: map.drawings.filter((drawing) => drawingFullyOutside(drawing, nextW, nextH))
	};
}

export function resizeMap(map: BattleMap, width: number, height: number): BattleMap {
	const nextW = clampMapSize(width);
	const nextH = clampMapSize(height);
	if (nextW === map.width && nextH === map.height) return map;
	const loss = resizeLoss(map, nextW, nextH);
	const lostTokenIds = new Set(loss.tokens.map((token) => token.id));
	const lostFog = new Set(loss.fog);
	const lostDrawings = new Set(loss.drawings.map((drawing) => drawing.id));
	return stamp(map, {
		width: nextW,
		height: nextH,
		tokens: map.tokens.filter((token) => !lostTokenIds.has(token.id)),
		fog: map.fog.filter((key) => !lostFog.has(key)),
		drawings: map.drawings.filter((drawing) => !lostDrawings.has(drawing.id))
	});
}

export function setGridVisible(map: BattleMap, gridVisible: boolean): BattleMap {
	return map.gridVisible === gridVisible ? map : stamp(map, { gridVisible });
}

export function setBackgroundAlign(
	map: BattleMap,
	align: { bgSquareSize?: number; bgOffsetX?: number; bgOffsetY?: number }
): BattleMap {
	const bgSquareSize = isFiniteNumber(align.bgSquareSize)
		? Math.max(0, Math.min(4000, align.bgSquareSize))
		: map.bgSquareSize;
	const bgOffsetX = isFiniteNumber(align.bgOffsetX)
		? Math.max(-40, Math.min(40, align.bgOffsetX))
		: map.bgOffsetX;
	const bgOffsetY = isFiniteNumber(align.bgOffsetY)
		? Math.max(-40, Math.min(40, align.bgOffsetY))
		: map.bgOffsetY;
	if (
		bgSquareSize === map.bgSquareSize &&
		bgOffsetX === map.bgOffsetX &&
		bgOffsetY === map.bgOffsetY
	) {
		return map;
	}
	return stamp(map, { bgSquareSize, bgOffsetX, bgOffsetY });
}

export function setMapBackground(map: BattleMap, background: string | null): BattleMap {
	const next = background === null ? null : normalizeImage(background, MAX_MAP_BACKGROUND_CHARS);
	if (background !== null && next === null) return map;
	if (map.background === next) return map;
	return stamp(map, {
		background: next,
		bgSquareSize: next ? map.bgSquareSize : 0,
		bgOffsetX: next ? map.bgOffsetX : 0,
		bgOffsetY: next ? map.bgOffsetY : 0
	});
}

function normalizeSizeField(value: unknown, fallback: number): number | null {
	if (value === undefined) return fallback;
	if (!Number.isInteger(value) || (value as number) < MIN_MAP_SIZE || (value as number) > MAX_MAP_SIZE) {
		return null;
	}
	return value as number;
}

/**
 * Validate and upgrade one saved map. Older 8x8 maps without size, drawings
 * or token portraits become safe defaults; malformed maps are rejected.
 */
export function normalizeBattleMap(value: unknown): BattleMap | null {
	if (!value || typeof value !== 'object') return null;
	const map = value as Partial<BattleMap> & Record<string, unknown>;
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
	if (map.campaignId !== null && map.campaignId !== undefined && typeof map.campaignId !== 'string') {
		return null;
	}

	const width = normalizeSizeField(map.width, DEFAULT_MAP_WIDTH);
	const height = normalizeSizeField(map.height, DEFAULT_MAP_HEIGHT);
	if (width === null || height === null) return null;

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
			!Number.isInteger(token.y)
		) {
			return null;
		}
		const size = token.size === undefined ? 'medium' : token.size;
		if (!isTokenSize(size)) return null;
		const placed: VttToken = {
			id: token.id,
			name: token.name,
			source: token.source,
			refId: token.refId ?? null,
			x: token.x as number,
			y: token.y as number,
			hp: normalizeHp(token.hp),
			conditions: Array.isArray(token.conditions)
				? SRD_CONDITIONS.filter((condition) => token.conditions?.includes(condition))
				: [],
			size,
			image: normalizeImage(token.image, MAX_TOKEN_IMAGE_CHARS)
		};
		if (!tokenFitsOnMap({ width, height }, placed)) return null;
		if (tokens.some((other) => tokensOverlap(other, placed))) return null;
		tokens.push(placed);
	}

	const fog: string[] = [];
	for (const key of map.fog) {
		if (typeof key !== 'string') return null;
		const cell = parseCellKey(key);
		if (!cell || !isValidCell(cell.x, cell.y, width, height)) return null;
		const normalised = cellKey(cell.x, cell.y);
		if (!fog.includes(normalised)) fog.push(normalised);
	}

	const drawings: MapDrawing[] = [];
	if (map.drawings !== undefined) {
		if (!Array.isArray(map.drawings) || map.drawings.length > MAX_DRAWINGS) return null;
		for (const raw of map.drawings) {
			const drawing = normalizeDrawing(raw);
			if (!drawing) return null;
			drawings.push(drawing);
		}
	}

	const background = normalizeImage(map.background, MAX_MAP_BACKGROUND_CHARS);
	const gridVisible = map.gridVisible === undefined ? true : map.gridVisible === true;
	if (map.gridVisible !== undefined && typeof map.gridVisible !== 'boolean') return null;

	const bgSquareSize =
		map.bgSquareSize === undefined
			? 0
			: isFiniteNumber(map.bgSquareSize) && map.bgSquareSize >= 0 && map.bgSquareSize <= 4000
				? map.bgSquareSize
				: null;
	const bgOffsetX =
		map.bgOffsetX === undefined
			? 0
			: isFiniteNumber(map.bgOffsetX) && Math.abs(map.bgOffsetX) <= 40
				? map.bgOffsetX
				: null;
	const bgOffsetY =
		map.bgOffsetY === undefined
			? 0
			: isFiniteNumber(map.bgOffsetY) && Math.abs(map.bgOffsetY) <= 40
				? map.bgOffsetY
				: null;
	if (bgSquareSize === null || bgOffsetX === null || bgOffsetY === null) return null;

	return {
		id: map.id,
		name: map.name,
		campaignId: map.campaignId ?? null,
		schemaVersion: MAP_SCHEMA_VERSION,
		width,
		height,
		tokens,
		fog,
		drawings,
		background,
		gridVisible,
		bgSquareSize,
		bgOffsetX,
		bgOffsetY,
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
