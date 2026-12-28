import { describe, expect, it } from 'vitest';
import {
	parseClassTable,
	slotsAtLevel,
	pactSlotLevel,
	parseSkillChoices,
	SKILLS,
	SKILL_NAMES,
	type ClassTable
} from '#lib/core/class-tables.ts';

// Snippets shaped exactly like the SRD 5.1 class records (Open5e `table`).
const WIZARD_TABLE = [
	'| Level | Proficiency Bonus | Features                       | Cantrips Known | 1st | 2nd | 3rd | 4th | 5th | 6th | 7th | 8th | 9th |',
	'|-------|-------------------|--------------------------------|----------------|-----|-----|-----|-----|-----|-----|-----|-----|-----|',
	'| 1st   | +2                | Spellcasting, Arcane Recovery  | 3              | 2   | -   | -   | -   | -   | -   | -   | -   | -   |',
	'| 2nd   | +2                | Arcane Tradition               | 3              | 3   | -   | -   | -   | -   | -   | -   | -   | -   |',
	'| 3rd   | +2                | Subclass Feature               | 3              | 4   | 2   | -   | -   | -   | -   | -   | -   | -   |'
].join('\n');

const WARLOCK_TABLE = [
	'| Level | Proficiency Bonus | Features                        | Cantrips Known | Spells Known | Spell Slots | Slot Level | Invocations Known |',
	'|-------|-------------------|---------------------------------|----------------|--------------|-------------|------------|-------------------|',
	'| 1st   | +2                | Otherworldly Patron, Pact Magic | 2              | 2            | 1           | 1st        | -                 |',
	'| 2nd   | +2                | Eldritch Invocations            | 2              | 3            | 2           | 1st        | 2                 |',
	'| 5th   | +3                | Arcane Recovery improved        | 3              | 6            | 2           | 3rd        | 5                 |'
].join('\n');

const FIGHTER_TABLE = [
	'| Level | Proficiency Bonus | Features                                          |',
	'|-------|-------------------|---------------------------------------------------|',
	'| 1st   | +2                | Fighting Style, Second Wind                       |',
	'| 2nd   | +2                | Action Surge (one use)                            |'
].join('\n');

describe('parseClassTable', () => {
	it('parses a full caster table (wizard)', () => {
		const t = parseClassTable(WIZARD_TABLE);
		expect(t.isWarlock).toBe(false);
		expect(t.cantripsKnown[1]).toBe(3);
		// rows keep all 9 columns; absent levels are zeros
		expect(t.slots[1][0]).toBe(2);
		expect(t.slots[1].slice(1).every((n) => n === 0)).toBe(true);
		expect(t.slots[3].slice(0, 2)).toEqual([4, 2]);
		// dashes become 0 and rows without any slot are dropped
		expect(t.slots[2][0]).toBe(3);
		expect(t.slots[4]).toBeUndefined();
	});

	it('parses a warlock pact magic table', () => {
		const t = parseClassTable(WARLOCK_TABLE);
		expect(t.isWarlock).toBe(true);
		expect(t.pact[1]).toEqual({ count: 1, level: 1 });
		expect(t.pact[2]).toEqual({ count: 2, level: 1 });
		expect(t.pact[5]).toEqual({ count: 2, level: 3 });
		expect(Object.keys(t.slots)).toHaveLength(0);
	});

	it('reads feature names and skips empty rows', () => {
		expect(parseClassTable(FIGHTER_TABLE).features[1]).toEqual(['Fighting Style', 'Second Wind']);
		const gap = '| Level | Features |\n|---|---|\n| 3rd | - |';
		expect(parseClassTable(gap).features[3]).toEqual([]);
	});

	it('handles a non-caster table (no slot columns)', () => {
		const t = parseClassTable(FIGHTER_TABLE);
		expect(t.isWarlock).toBe(false);
		expect(Object.keys(t.slots)).toHaveLength(0);
		expect(t.cantripsKnown[1]).toBeUndefined();
	});

	it('returns an empty table for junk or missing input', () => {
		expect(parseClassTable(null).slots).toEqual({});
		expect(parseClassTable('not a table').isWarlock).toBe(false);
		expect(parseClassTable('| foo | bar |').pact).toEqual({});
	});
});

describe('slotsAtLevel', () => {
	it('returns the wizard row for the level', () => {
		const t: ClassTable = parseClassTable(WIZARD_TABLE);
		expect(slotsAtLevel(t, 3)).toEqual({ 1: 4, 2: 2 });
		expect(slotsAtLevel(t, 1)).toEqual({ 1: 2 });
	});

	it('falls back to the nearest level below', () => {
		const t: ClassTable = parseClassTable(WIZARD_TABLE);
		// table above stops at 3rd; level 4 should reuse the 3rd row
		expect(slotsAtLevel(t, 4)).toEqual({ 1: 4, 2: 2 });
	});

	it('maps warlock pact slots onto key 1', () => {
		const t: ClassTable = parseClassTable(WARLOCK_TABLE);
		expect(slotsAtLevel(t, 2)).toEqual({ 1: 2 });
		expect(pactSlotLevel(t, 5)).toBe(3);
		expect(pactSlotLevel(t, 1)).toBe(1);
	});

	it('empty for non-casters and null tables', () => {
		expect(slotsAtLevel(parseClassTable(FIGHTER_TABLE), 5)).toEqual({});
		expect(slotsAtLevel(null, 5)).toEqual({});
	});
});

describe('parseSkillChoices', () => {
	it('parses "Choose two from ..." with a trailing "and"', () => {
		const c = parseSkillChoices(
			'Choose two from Arcana, History, Insight, Investigation, Medicine, and Religion'
		);
		expect(c.count).toBe(2);
		expect(c.options).toEqual(['Arcana', 'History', 'Insight', 'Investigation', 'Medicine', 'Religion']);
	});

	it('repairs the Open5e "Animal, Handling" split', () => {
		const c = parseSkillChoices(
			'Choose two skills from Acrobatics, Animal, Handling, Athletics, History, Insight, Intimidation, Perception, and Survival'
		);
		expect(c.options).toContain('Animal Handling');
		expect(c.options).not.toContain('Handling');
		expect(c.count).toBe(2);
	});

	it('parses "Choose any three" as the full skill list', () => {
		const c = parseSkillChoices('Choose any three');
		expect(c.count).toBe(3);
		expect(c.options).toEqual(SKILL_NAMES);
		expect(SKILL_NAMES).toHaveLength(18);
	});

	it('returns an empty choice for missing text', () => {
		expect(parseSkillChoices(null)).toEqual({ count: 0, options: [] });
		expect(parseSkillChoices('')).toEqual({ count: 0, options: [] });
	});

	it('every skill maps to a governing ability', () => {
		expect(SKILLS.every((s) => ['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(s.ability))).toBe(true);
	});
});