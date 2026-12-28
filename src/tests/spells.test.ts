import { describe, expect, it } from 'vitest';
import {
	arcanumLevels,
	castingRules,
	castOptions,
	castSpell,
	classSpells,
	maxSpellLevel,
	preparedLimit,
	spellNumbers,
	toSheetSpell
} from '#lib/core/spells.ts';
import { finishLongRest } from '#lib/core/play.ts';
import { classDesc, classTable, hero, spell, SPELLS } from './srd-fixtures.ts';

const wizardTable = classTable('Wizard');
const warlockTable = classTable('Warlock');
const plain = { name: 'Magic Missile', concentration: false };

describe('spell numbers', () => {
	it('uses the class ability', () => {
		const d = hero('Wizard', 5, { scores: { str: 8, dex: 8, con: 8, int: 18, wis: 8, cha: 8 } });
		expect(spellNumbers(d)).toEqual({ modifier: 4, saveDc: 15, attackBonus: 7 });
		expect(spellNumbers(hero('Fighter', 5))).toBeNull();
	});
});

describe('casting', () => {
	it('offers slots of the spell level or higher', () => {
		const d = hero('Wizard', 5, { slots: { 1: 0, 2: 1 } });
		expect(castOptions(d, wizardTable, 1).map((o) => [o.level, o.left])).toEqual([[1, 0], [2, 1], [3, 2]]);
		expect(castOptions(d, wizardTable, 4)).toEqual([]);
		expect(castOptions(d, wizardTable, 0)).toEqual([]);
	});

	it('spends the chosen slot and refuses an empty one', () => {
		const d = hero('Wizard', 5, { slots: { 1: 1 } });
		const [first] = castOptions(d, wizardTable, 1);
		const after = castSpell(d, wizardTable, plain, first);
		expect(after.slots[1]).toBe(0);
		expect(() => castSpell(after, wizardTable, plain, first)).toThrow(/No level 1 slots/);
	});

	it('spends nothing for cantrips and rituals', () => {
		const d = hero('Wizard', 5);
		expect(castSpell(d, wizardTable, plain, null)).toEqual(d);
	});

	it('tracks one concentration spell at a time', () => {
		const d = castSpell(hero('Wizard', 5), wizardTable, { name: 'Fly', concentration: true }, null);
		expect(d.concentration).toBe('Fly');
		expect(castSpell(d, wizardTable, plain, null).concentration).toBe('Fly');
		expect(castSpell(d, wizardTable, { name: 'Haste', concentration: true }, null).concentration).toBe('Haste');
	});
});

describe('Warlock Pact Magic', () => {
	it('casts at the pact slot level but spends key 1', () => {
		const d = hero('Warlock', 5);
		const options = castOptions(d, warlockTable, 1);
		expect(options).toEqual([{ kind: 'slot', key: 1, level: 3, left: 2 }]);
		expect(castSpell(d, warlockTable, plain, options[0]).slots).toEqual({ 1: 1 });
		expect(castOptions(d, warlockTable, 3)).toHaveLength(1);
		expect(castOptions(d, warlockTable, 4)).toEqual([]);
		expect(maxSpellLevel(warlockTable, 5)).toBe(3);
	});

	it('uses Mystic Arcanum once per long rest without a slot', () => {
		const d = hero('Warlock', 13);
		expect(arcanumLevels(warlockTable, 13)).toEqual([6, 7]);
		expect(maxSpellLevel(warlockTable, 13)).toBe(7);
		const [arcanum] = castOptions(d, warlockTable, 6);
		expect(arcanum).toEqual({ kind: 'arcanum', key: 6, level: 6, left: 1 });
		const used = castSpell(d, warlockTable, plain, arcanum);
		expect(used.slots).toEqual({});
		expect(castOptions(used, warlockTable, 6)[0].left).toBe(0);
		expect(() => castSpell(used, warlockTable, plain, arcanum)).toThrow(/already used/);
		expect(castOptions(finishLongRest(used, warlockTable), warlockTable, 6)[0].left).toBe(1);
	});
});

describe('casting rules from the class text', () => {
	it('knows who prepares and who casts rituals', () => {
		const rules = (name: string) => castingRules(classDesc(name));
		expect(rules('Wizard')).toEqual({ prepares: true, halfLevel: false, rituals: true, ritualUnprepared: true });
		expect(rules('Cleric')).toEqual({ prepares: true, halfLevel: false, rituals: true, ritualUnprepared: false });
		expect(rules('Paladin')).toEqual({ prepares: true, halfLevel: true, rituals: false, ritualUnprepared: false });
		expect(rules('Bard')).toMatchObject({ prepares: false, rituals: true });
		expect(rules('Warlock')).toMatchObject({ prepares: false, rituals: false });
	});

	it('works out how many spells can be prepared', () => {
		expect(preparedLimit(hero('Wizard', 5), castingRules(classDesc('Wizard')))).toBe(7);
		expect(preparedLimit(hero('Paladin', 5), castingRules(classDesc('Paladin')))).toBe(4);
		const dim = hero('Wizard', 1, { scores: { str: 8, dex: 8, con: 8, int: 6, wis: 8, cha: 8 } });
		expect(preparedLimit(dim, castingRules(classDesc('Wizard')))).toBe(1);
	});
});

describe('spell lists', () => {
	it('filters by spell_lists', () => {
		const names = classSpells(SPELLS, 'Wizard').map((s) => s.name);
		expect(names).toContain('Magic Missile');
		expect(names).not.toContain('Cure Wounds');
	});

	it('copies the fields the sheet stores', () => {
		expect(toSheetSpell(spell('Magic Missile'))).toEqual({
			slug: 'magic-missile', name: 'Magic Missile', level: 1, prepared: false
		});
	});
});
