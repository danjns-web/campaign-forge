import { describe, expect, it } from 'vitest';
import {
	MAP_HEIGHT,
	MAP_WIDTH,
	addToken,
	createBattleMap,
	emptyMapHistory,
	firstFreeCell,
	isFogged,
	isValidCell,
	moveToken,
	normalizeBattleMap,
	recordMapChange,
	redoMap,
	removeToken,
	revealAll,
	setFog,
	setTokenConditions,
	setTokenHp,
	toggleFog,
	toggleTokenCondition,
	tokenStatusLabel,
	undoMap,
	visibleTokens,
	addDrawing,
	eraseDrawingsAt,
	fogRectangle,
	moveToken as moveTokenAgain,
	paintFog,
	resizeLoss,
	resizeMap,
	rulerFeet,
	setTokenSize,
	tokenFootprint,
	visibleDrawings,
	type BattleMap,
	type VttToken
} from '#lib/core/vtt.ts';

function token(id: string, x: number, y: number, size: VttToken['size'] = 'medium'): VttToken {
	return { id, name: id, source: 'manual', refId: null, x, y, hp: null, conditions: [], size, image: null };
}

function mapWith(tokens: VttToken[]): BattleMap {
	return { ...createBattleMap('Test map'), tokens };
}

describe('battle maps', () => {
	it('creates an empty map with a useful fallback name', () => {
		const map = createBattleMap('  ', 'campaign-1');
		expect(map.name).toBe('Battle map');
		expect(map.campaignId).toBe('campaign-1');
		expect(map.tokens).toEqual([]);
		expect(map.fog).toEqual([]);
	});

	it('uses the centre for the first token, then the first free square', () => {
		const empty = createBattleMap('Test');
		expect(firstFreeCell(empty)).toEqual({ x: 4, y: 4 });
		const occupied = mapWith([token('centre', 4, 4)]);
		expect(firstFreeCell(occupied)).toEqual({ x: 0, y: 0 });
	});

	it('adds a token and leaves a full map unchanged', () => {
		const empty = createBattleMap('Test');
		const added = addToken(empty, { name: '  ', source: 'manual', refId: null });
		expect(added.tokens).toHaveLength(1);
		expect(added.tokens[0].name).toBe('Token');
		expect(added.tokens[0].x).toBe(4);
		expect(added.tokens[0].y).toBe(4);

		const fullTokens: VttToken[] = [];
		for (let y = 0; y < MAP_HEIGHT; y++) {
			for (let x = 0; x < MAP_WIDTH; x++) fullTokens.push(token(`${x},${y}`, x, y));
		}
		const full = mapWith(fullTokens);
		expect(firstFreeCell(full)).toBeNull();
		expect(addToken(full, { name: 'extra', source: 'manual', refId: null })).toBe(full);
	});
});

describe('token movement', () => {
	it('moves a token to an empty valid square', () => {
		const map = mapWith([token('hero', 1, 1)]);
		const moved = moveToken(map, 'hero', 3, 2);
		expect(moved.tokens[0]).toMatchObject({ x: 3, y: 2 });
	});

	it('rejects occupied, missing and out-of-bounds moves', () => {
		const map = mapWith([token('hero', 1, 1), token('guard', 2, 2)]);
		expect(moveToken(map, 'hero', 2, 2)).toBe(map);
		expect(moveToken(map, 'missing', 3, 3)).toBe(map);
		expect(moveToken(map, 'hero', -1, 0)).toBe(map);
		expect(moveToken(map, 'hero', MAP_WIDTH, 0)).toBe(map);
		expect(isValidCell(0, 0)).toBe(true);
		expect(isValidCell(MAP_WIDTH, MAP_HEIGHT)).toBe(false);
	});

	it('removes only the requested token', () => {
		const map = mapWith([token('hero', 1, 1), token('guard', 2, 2)]);
		expect(removeToken(map, 'hero').tokens.map((t) => t.id)).toEqual(['guard']);
	});
});

describe('fog of war', () => {
	it('toggles fog and reveals individual squares', () => {
		let map = createBattleMap('Test');
		map = toggleFog(map, 2, 3);
		expect(isFogged(map, 2, 3)).toBe(true);
		map = toggleFog(map, 2, 3);
		expect(isFogged(map, 2, 3)).toBe(false);
		map = setFog(map, 2, 3, true);
		map = setFog(map, 2, 3, false);
		expect(map.fog).toEqual([]);
		expect(toggleFog(map, -1, 0)).toBe(map);
	});

	it('reveals the whole map and hides tokens in player view', () => {
		let map = mapWith([token('hero', 1, 1), token('guard', 2, 2)]);
		map = setFog(map, 1, 1, true);
		map = setFog(map, 2, 2, true);
		expect(visibleTokens(map, true)).toEqual([]);
		expect(visibleTokens(map, false).map((t) => t.id)).toEqual(['hero', 'guard']);
		map = revealAll(map);
		expect(map.fog).toEqual([]);
		expect(visibleTokens(map, true).map((t) => t.id)).toEqual(['hero', 'guard']);
	});
});

describe('token HP and SRD conditions', () => {
	it('sets, clamps and clears HP', () => {
		const map = mapWith([token('hero', 1, 1)]);
		const hurt = setTokenHp(map, 'hero', { current: 12, max: 20 });
		expect(hurt.tokens[0].hp).toEqual({ current: 12, max: 20 });
		expect(setTokenHp(hurt, 'hero', { current: 99, max: 20 }).tokens[0].hp).toEqual({
			current: 20,
			max: 20
		});
		expect(setTokenHp(hurt, 'hero', { current: -4, max: 20 }).tokens[0].hp).toEqual({
			current: 0,
			max: 20
		});
		expect(setTokenHp(hurt, 'hero', null).tokens[0].hp).toBeNull();
		expect(setTokenHp(hurt, 'missing', { current: 1, max: 1 })).toBe(hurt);
	});

	it('toggles SRD conditions, drops unknown labels and keeps canonical order', () => {
		let map = mapWith([token('hero', 1, 1)]);
		map = toggleTokenCondition(map, 'hero', 'Prone');
		map = toggleTokenCondition(map, 'hero', 'Poisoned');
		expect(map.tokens[0].conditions).toEqual(['Poisoned', 'Prone']);
		expect(toggleTokenCondition(map, 'hero', 'Sleepy')).toBe(map);
		map = toggleTokenCondition(map, 'hero', 'Poisoned');
		expect(map.tokens[0].conditions).toEqual(['Prone']);
		expect(setTokenConditions(map, 'hero', ['Blinded', 'Blinded', 'Unknown']).tokens[0].conditions).toEqual([
			'Blinded'
		]);
		expect(tokenStatusLabel({ ...token('hero', 1, 1), hp: { current: 3, max: 8 }, conditions: ['Prone'] })).toBe(
			'HP 3/8 · Prone'
		);
	});
});

describe('map undo and redo', () => {
	it('steps backwards and forwards through token and fog edits', () => {
		const initial = mapWith([token('hero', 1, 1)]);
		const moved = moveToken(initial, 'hero', 2, 1);
		const fogged = toggleFog(moved, 2, 1);
		let history = emptyMapHistory();
		history = recordMapChange(history, initial);
		history = recordMapChange(history, moved);

		const undoFog = undoMap(history, fogged);
		expect(undoFog?.map).toBe(moved);
		const undoMove = undoMap(undoFog!.history, undoFog!.map);
		expect(undoMove?.map).toBe(initial);
		expect(undoMove?.map.tokens[0]).toMatchObject({ x: 1, y: 1 });
		expect(undoMap(undoMove!.history, undoMove!.map)).toBeNull();

		const redoMove = redoMap(undoMove!.history, undoMove!.map);
		expect(redoMove?.map).toBe(moved);
		const redoFog = redoMap(redoMove!.history, redoMove!.map);
		expect(redoFog?.map).toBe(fogged);
		expect(redoMap(redoFog!.history, redoFog!.map)).toBeNull();
	});

	it('clears the redo branch on a fresh change and caps history', () => {
		const map = mapWith([token('hero', 1, 1)]);
		let history = recordMapChange(emptyMapHistory(), map);
		history = undoMap(history, map)!.history;
		expect(history.future).toHaveLength(1);
		history = recordMapChange(history, map);
		expect(history.future).toEqual([]);
		for (let i = 0; i < 60; i++) history = recordMapChange(history, map);
		expect(history.past).toHaveLength(40);
	});
});

describe('saved map normalization', () => {
	it('upgrades v4 maps that lack HP, conditions and background fields', () => {
		const base = createBattleMap('Legacy');
		const legacy = {
			...base,
			tokens: [{ id: 'hero', name: 'Hero', source: 'manual', refId: null, x: 1, y: 1 }],
			fog: ['1,1']
		};
		delete (legacy as Partial<BattleMap>).background;
		const normalized = normalizeBattleMap(legacy);
		expect(normalized).not.toBeNull();
		expect(normalized?.tokens[0]).toMatchObject({ hp: null, conditions: [] });
		expect(normalized?.background).toBeNull();
		expect(normalized?.fog).toEqual(['1,1']);
	});

	it('rejects malformed maps and keeps valid background data only', () => {
		const map = createBattleMap('Valid');
		expect(normalizeBattleMap({ ...map, fog: ['9,9'] })).toBeNull();
		expect(normalizeBattleMap({ ...map, tokens: [{ ...token('x', 1, 1), x: -1 }] })).toBeNull();
		const withBg = normalizeBattleMap({ ...map, background: 'data:image/webp;base64,AAAA' });
		expect(withBg?.background).toBe('data:image/webp;base64,AAAA');
		expect(normalizeBattleMap({ ...map, background: 'https://example.com/map.png' })?.background).toBeNull();
	});

	it('opens old 8 by 8 maps and fills the new defaults', () => {
		const legacy = {
			id: 'old-map',
			name: 'Live map',
			campaignId: null,
			tokens: [{ id: 'hero', name: 'Hero', source: 'manual', refId: null, x: 2, y: 3 }],
			fog: ['0,0', '7,7'],
			background: 'data:image/png;base64,AAAA',
			createdAt: '2026-01-01T00:00:00.000Z',
			updatedAt: '2026-01-01T00:00:00.000Z'
		};
		const normalized = normalizeBattleMap(legacy);
		expect(normalized).toMatchObject({
			width: 8,
			height: 8,
			gridVisible: true,
			bgSquareSize: 0,
			bgOffsetX: 0,
			bgOffsetY: 0,
			drawings: []
		});
		expect(normalized?.tokens[0]).toMatchObject({ x: 2, y: 3, size: 'medium', image: null });
		expect(normalized?.fog).toEqual(['0,0', '7,7']);
		expect(normalized?.background).toBe('data:image/png;base64,AAAA');
	});
});

describe('token size and footprints', () => {
	it('lets large tokens occupy their footprint and blocks overlaps', () => {
		expect(tokenFootprint('tiny')).toBe(1);
		expect(tokenFootprint('large')).toBe(2);
		expect(tokenFootprint('gargantuan')).toBe(4);
		let map = createBattleMap('Hall', null, 12, 10);
		map = { ...map, tokens: [token('ogre', 1, 1, 'large'), token('scout', 4, 4)] };
		expect(moveToken(map, 'scout', 2, 2)).toBe(map);
		expect(moveToken(map, 'scout', 3, 1).tokens.find((item) => item.id === 'scout')).toMatchObject({
			x: 3,
			y: 1
		});
		expect(moveToken(map, 'ogre', 11, 1)).toBe(map);
		expect(setTokenSize(map, 'scout', 'huge').tokens.find((item) => item.id === 'scout')?.size).toBe('huge');
		expect(setTokenSize(map, 'ogre', 'gargantuan')).toBe(map);
	});
});

describe('map resize', () => {
	it('grows a map without moving tokens and reports shrink losses', () => {
		let map = createBattleMap('Yard');
		map = { ...map, tokens: [token('hero', 7, 7)] };
		map = setFog(map, 7, 0, true);
		const grown = resizeMap(map, 20, 16);
		expect(grown.width).toBe(20);
		expect(grown.tokens[0]).toMatchObject({ x: 7, y: 7 });
		const loss = resizeLoss(grown, 6, 6);
		expect(loss.tokens.map((item) => item.id)).toEqual(['hero']);
		expect(loss.fog).toEqual(['7,0']);
		const shrunk = resizeMap(grown, 6, 6);
		expect(shrunk.tokens).toEqual([]);
		expect(shrunk.fog).toEqual([]);
		expect(resizeMap(map, 3, 8).width).toBe(4);
		expect(resizeMap(map, 80, 8).width).toBe(60);
	});
});

describe('drawing tools and brush fog', () => {
	it('saves ruler, shapes and freehand marks, and covers them with undo data', () => {
		let map = createBattleMap('Tools', null, 16, 12);
		expect(rulerFeet(0, 0, 3, 4)).toBe(25);
		map = addDrawing(map, {
			id: 'r1',
			kind: 'ruler',
			color: '#d9a648',
			hidden: false,
			x1: 0,
			y1: 0,
			x2: 3,
			y2: 4
		});
		map = addDrawing(map, {
			id: 'box',
			kind: 'rect',
			color: '#c8524a',
			hidden: true,
			x: 1,
			y: 1,
			w: 2,
			h: 2
		});
		map = addDrawing(map, {
			id: 'ink',
			kind: 'freehand',
			color: '#f1ead9',
			hidden: false,
			width: 0.12,
			points: [
				{ x: 0.2, y: 0.2 },
				{ x: 1.4, y: 1.1 }
			]
		});
		expect(map.drawings).toHaveLength(3);
		expect(visibleDrawings(map, true).map((drawing) => drawing.id)).toEqual(['r1', 'ink']);
		map = eraseDrawingsAt(map, 2.8, 2.8);
		expect(map.drawings.some((drawing) => drawing.id === 'box')).toBe(false);
		map = paintFog(map, [{ x: 1, y: 1 }, { x: 2, y: 1 }], true);
		map = fogRectangle(map, 4, 4, 5, 5, true);
		expect(map.fog).toEqual(expect.arrayContaining(['1,1', '2,1', '4,4', '5,5']));
		const roundTrip = normalizeBattleMap(map);
		expect(roundTrip?.drawings).toHaveLength(2);
		expect(roundTrip?.fog.length).toBe(6);
		expect(moveTokenAgain(map, 'missing', 0, 0)).toBe(map);
	});
});
