import { describe, expect, it } from 'vitest';
import { searchItems } from '#lib/core/search.ts';

interface Item {
	name: string;
	meta?: string;
}

const items: Item[] = [
	{ name: 'Goblin', meta: 'CR 1/4' },
	{ name: 'Goblin Boss', meta: 'CR 1' },
	{ name: 'Bandit', meta: 'CR 1/8' },
	{ name: 'Fireball', meta: 'Level 3 · evocation' }
];

describe('searchItems', () => {
	it('returns everything, capped, when the query is empty', () => {
		expect(searchItems(items, '', { name: (i) => i.name })).toEqual(items);
		expect(searchItems(items, '   ', { name: (i) => i.name, limit: 2 })).toEqual(items.slice(0, 2));
	});

	it('matches names first and ranks exact/prefix before substring', () => {
		const hits = searchItems(items, 'goblin', { name: (i) => i.name });
		expect(hits.map((i) => i.name)).toEqual(['Goblin', 'Goblin Boss']);
	});

	it('falls back to the extra field only when the name does not match', () => {
		const hits = searchItems(items, 'evocation', { name: (i) => i.name, extra: (i) => i.meta ?? '' });
		expect(hits.map((i) => i.name)).toEqual(['Fireball']);
	});

	it('respects the limit after ranking', () => {
		const hits = searchItems(items, 'goblin', { name: (i) => i.name, limit: 1 });
		expect(hits.map((i) => i.name)).toEqual(['Goblin']);
	});

	it('is case-insensitive and trims the query', () => {
		const hits = searchItems(items, '  BANDIT ', { name: (i) => i.name });
		expect(hits.map((i) => i.name)).toEqual(['Bandit']);
	});
});
