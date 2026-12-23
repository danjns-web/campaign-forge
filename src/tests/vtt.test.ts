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
	type BattleMap,
	type VttToken
} from '#lib/core/vtt.ts';

function token(id: string, x: number, y: number): VttToken {
	return { id, name: id, source: 'manual', refId: null, x, y, hp: null, conditions: [] };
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
});
