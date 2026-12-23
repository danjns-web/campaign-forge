import { describe, expect, it } from 'vitest';
import {
	validateCustom,
	mergeCustom,
	serializeCustom,
	parseCustomImport,
	newCustomEntry,
	emptyCreatureData,
	emptyItemData,
	statblockPropsFromCustom,
	formatMod,
	isCustomKind,
	type CustomEntry
} from '#lib/core/custom.ts';
import { ABILITY_LABELS } from '#lib/core/character.ts';

function monster(over: Partial<ReturnType<typeof emptyCreatureData>> = {}, name = 'Test Horror') {
	return newCustomEntry('monster', name, { ...emptyCreatureData(), type: 'aberration', actions: [{ name: 'Slam', desc: '1d6 bludgeoning.' }], ...over });
}

describe('validateCustom', () => {
	it('accepts a complete monster', () => {
		expect(validateCustom('monster', 'Test Horror', monster().data)).toEqual([]);
	});

	it('rejects an empty name and ability out of range', () => {
		const issues = validateCustom('monster', '', monster({ strength: 99, dexterity: -3 }).data);
		expect(issues.some((i) => /name/i.test(i))).toBe(true);
		expect(issues.filter((i) => /between 1 and 30/.test(i))).toHaveLength(2);
	});

	it('requires at least one action for monsters but not NPCs', () => {
		const bare = { ...emptyCreatureData(), actions: [] };
		expect(validateCustom('monster', 'X', bare).some((i) => /action/i.test(i))).toBe(true);
		expect(validateCustom('npc', 'X', bare)).toEqual([]);
	});

	it('requires a description for items', () => {
		expect(validateCustom('item', 'Sword', emptyItemData()).length).toBe(1);
		expect(validateCustom('item', 'Sword', { ...emptyItemData(), desc: 'A sword.' })).toEqual([]);
	});
});

describe('mergeCustom', () => {
	it('keeps the newer copy per id and adds new entries', () => {
		const a = { ...monster({}, 'Old'), updatedAt: '2026-01-01T00:00:00.000Z' };
		const aNewer = { ...a, name: 'New', updatedAt: '2026-12-15T10:00:00.000Z' };
		const aOlder = { ...a, name: 'Older', updatedAt: '2025-06-01T00:00:00.000Z' };
		const b = monster({}, 'Other');
		const merged = mergeCustom([a], [aNewer, b]);
		expect(merged).toHaveLength(2);
		expect(merged.find((e) => e.id === a.id)?.name).toBe('New');
		expect(mergeCustom([a], [aOlder])[0].name).toBe('Old');
	});
});

describe('export / import', () => {
	it('round-trips entries', () => {
		const entries = [monster(), newCustomEntry('item', 'Luck Blade', { ...emptyItemData(), desc: 'Very lucky.' })];
		const text = serializeCustom(entries);
		const parsed = parseCustomImport(text);
		expect(parsed).toHaveLength(2);
		expect(parsed.map((e) => e.name).sort()).toEqual(['Luck Blade', 'Test Horror']);
	});

	it('rejects foreign or broken files', () => {
		expect(() => parseCustomImport('{not json')).toThrow(/JSON/i);
		expect(() => parseCustomImport('{"hello":1}')).toThrow(/homebrew export/i);
		expect(() => parseCustomImport(JSON.stringify({ format: 'campaign-forge-homebrew', version: 1, entries: [{ junk: true }] }))).toThrow(/no usable/i);
	});

	it('skips junk rows but keeps good ones', () => {
		const good = monster();
		const text = JSON.stringify({
			format: 'campaign-forge-homebrew',
			version: 1,
			entries: [good, { nope: 1 }]
		});
		expect(parseCustomImport(text)).toHaveLength(1);
	});
});

describe('statblock rendering props', () => {
	it('builds a monster statblock with modifiers and actions', () => {
		const entry = monster({ strength: 18, hitPoints: 71, hitDice: '9d8+36', armorClass: 15, armorDesc: 'natural armor' });
		const props = statblockPropsFromCustom(entry, ABILITY_LABELS);
		expect(props.name).toBe('Test Horror');
		expect(props.metaLine).toBe('aberration');
		expect(props.hpLine).toBe('71 (9d8+36) hit points');
		expect(props.acLine).toBe('15 (natural armor) armor class');
		const str = props.abilities.find((a) => a.key === 'str');
		expect(str?.score).toBe(18);
		expect(str?.mod).toBe(4);
		expect(props.sections[0].heading).toBe('Actions');
		expect(props.sections[0].items[0].name).toBe('Slam');
	});

	it('NPC meta line leads with the type and adds alignment', () => {
		const npc = newCustomEntry('npc', 'Grizzled Vet', {
			...emptyCreatureData(),
			type: 'humanoid',
			subtype: 'vet',
			alignment: 'neutral good'
		});
		const props = statblockPropsFromCustom(npc, ABILITY_LABELS);
		expect(props.metaLine).toBe('humanoid (vet) neutral good');
	});

	it('formats modifiers with a plus sign', () => {
		expect(formatMod(4)).toBe('+4');
		expect(formatMod(-1)).toBe('-1');
		expect(formatMod(0)).toBe('+0');
	});
});

describe('isCustomKind', () => {
	it('knows the three kinds only', () => {
		expect(isCustomKind('monster')).toBe(true);
		expect(isCustomKind('npc')).toBe(true);
		expect(isCustomKind('item')).toBe(true);
		expect(isCustomKind('spells')).toBe(false);
	});
});