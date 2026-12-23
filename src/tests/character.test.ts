import { describe, expect, it } from 'vitest';
import {
	abilityModifier,
	allModifiers,
	proficiencyBonus,
	averageDieRoll,
	hitPoints,
	hitDiceSides,
	srdAveragePerLevel,
	toAbilityKey,
	classInfoFromSrd,
	computeCharacter,
	skillBonus,
	longRest,
	clampSlots,
	normalizeDraft,
	type Scores,
	type CharacterDraft
} from '#lib/core/character.ts';

const scores = (v: number[]): Scores => ({
	str: v[0],
	dex: v[1],
	con: v[2],
	int: v[3],
	wis: v[4],
	cha: v[5]
});

describe('abilityModifier', () => {
	it('matches the SRD table', () => {
		expect(abilityModifier(1)).toBe(-5);
		expect(abilityModifier(8)).toBe(-1);
		expect(abilityModifier(9)).toBe(-1); // floor(-0.5) = -1
		expect(abilityModifier(10)).toBe(0);
		expect(abilityModifier(11)).toBe(0);
		expect(abilityModifier(12)).toBe(1);
		expect(abilityModifier(15)).toBe(2);
		expect(abilityModifier(16)).toBe(3);
		expect(abilityModifier(18)).toBe(4);
		expect(abilityModifier(20)).toBe(5);
		expect(abilityModifier(30)).toBe(10);
	});
});

describe('allModifiers', () => {
	it('maps every ability', () => {
		const m = allModifiers(scores([16, 14, 13, 8, 10, 12]));
		expect(m).toEqual({ str: 3, dex: 2, con: 1, int: -1, wis: 0, cha: 1 });
	});
});

describe('proficiencyBonus', () => {
	it('follows the SRD progression', () => {
		expect(proficiencyBonus(1)).toBe(2);
		expect(proficiencyBonus(4)).toBe(2);
		expect(proficiencyBonus(5)).toBe(3);
		expect(proficiencyBonus(8)).toBe(3);
		expect(proficiencyBonus(9)).toBe(4);
		expect(proficiencyBonus(12)).toBe(4);
		expect(proficiencyBonus(13)).toBe(5);
		expect(proficiencyBonus(16)).toBe(5);
		expect(proficiencyBonus(17)).toBe(6);
		expect(proficiencyBonus(20)).toBe(6);
	});

	it('clamps out-of-range levels', () => {
		expect(proficiencyBonus(0)).toBe(2);
		expect(proficiencyBonus(25)).toBe(6);
	});
});

describe('averageDieRoll', () => {
	it('averages dice the way HP tools do', () => {
		expect(averageDieRoll(6)).toBe(4);
		expect(averageDieRoll(8)).toBe(5);
		expect(averageDieRoll(10)).toBe(6);
		expect(averageDieRoll(12)).toBe(7);
	});
});

describe('hitPoints', () => {
	it('level 1 is the max die plus CON mod', () => {
		expect(hitPoints(1, 10, 3)).toBe(13);
		expect(hitPoints(1, 8, -1)).toBe(7);
	});

	it('average mode adds average rolls per level', () => {
		// d10, con +3, level 5: 10 + 3 + 4*6 = 37
		expect(hitPoints(5, 10, 3, 'average')).toBe(37);
	});

	it('max mode adds max rolls per level', () => {
		// d10, con +3, level 5: 10 + 3 + 4*10 = 53
		expect(hitPoints(5, 10, 3, 'max')).toBe(53);
	});

	it('clamps levels', () => {
		expect(hitPoints(0, 10, 0)).toBe(10);
		expect(hitPoints(99, 10, 0)).toBe(10 + 19 * 6);
	});
});

describe('hitDiceSides', () => {
	it('parses SRD hit dice strings', () => {
		expect(hitDiceSides('1d10')).toBe(10);
		expect(hitDiceSides(' 1D8 ')).toBe(8);
		expect(hitDiceSides('d12')).toBe(12);
		expect(hitDiceSides(undefined)).toBe(0);
		expect(hitDiceSides('nonsense')).toBe(0);
	});
});

describe('toAbilityKey', () => {
	it('maps full names and abbreviations', () => {
		expect(toAbilityKey('Strength')).toBe('str');
		expect(toAbilityKey('CHA')).toBe('cha');
		expect(toAbilityKey('wis')).toBe('wis');
		expect(toAbilityKey('luck')).toBeNull();
	});
});

describe('classInfoFromSrd', () => {
	it('builds ClassInfo from a real SRD class record shape', () => {
		const info = classInfoFromSrd({
			name: 'Fighter',
			hit_dice: '1d10',
			prof_saving_throws: 'Strength, Constitution',
			spellcasting_ability: '',
			hp_at_higher_levels: '1d10 (or 6) + your Constitution modifier per fighter level after 1st'
		});
		expect(info).toEqual({
			name: 'Fighter',
			hitDiceSides: 10,
			savingThrowAbilities: ['str', 'con'],
			spellcastingAbility: null,
			averagePerLevel: 6
		});
	});

	it('reads the spellcasting ability when present', () => {
		const info = classInfoFromSrd({
			name: 'Wizard',
			hit_dice: '1d6',
			prof_saving_throws: 'Intelligence, Wisdom',
			spellcasting_ability: 'Intelligence',
			hp_at_higher_levels: '1d6 (or 4) + your Constitution modifier per wizard level after 1st'
		});
		expect(info?.spellcastingAbility).toBe('Intelligence');
		expect(info?.averagePerLevel).toBe(4);
	});

	it('returns null for records without usable hit dice', () => {
		expect(classInfoFromSrd({ name: 'X' })).toBeNull();
		expect(classInfoFromSrd(null)).toBeNull();
	});
});

describe('srdAveragePerLevel', () => {
	it('parses the SRD "(or N)" average', () => {
		expect(srdAveragePerLevel('1d10 (or 6) + your Constitution modifier')).toBe(6);
		expect(srdAveragePerLevel('1d12 (or 7) + ...')).toBe(7);
	});

	it('returns null when the record has no stated average', () => {
		expect(srdAveragePerLevel('1d10 + your Constitution modifier')).toBeNull();
		expect(srdAveragePerLevel(undefined)).toBeNull();
	});
});

describe('computeCharacter', () => {
	const draft: CharacterDraft = {
		name: 'Test',
		className: 'Fighter',
		classInfo: {
			name: 'Fighter',
			hitDiceSides: 10,
			savingThrowAbilities: ['str', 'con'],
			spellcastingAbility: null,
			averagePerLevel: 6
		},
		raceName: '',
		level: 5,
		scores: scores([16, 14, 13, 8, 10, 12]),
		hpMode: 'average',
		armorClass: null,
		speed: 30,
		notes: '',
		skillProficiencies: [],
		slots: {},
		equipment: []
	};

	it('derives modifiers, proficiency, HP and saves', () => {
		const c = computeCharacter(draft);
		expect(c.modifiers.str).toBe(3);
		expect(c.proficiency).toBe(3);
		// d10, con +1, level 5 average: 10 + 1 + 4*6 = 35
		expect(c.maxHp).toBe(35);
		expect(c.savingThrowProficiencies).toEqual(['str', 'con']);
		expect(c.spellcastingAbility).toBeNull();
	});

	it('handles a classless character', () => {
		const c = computeCharacter({ ...draft, classInfo: null });
		expect(c.maxHp).toBe(0);
		expect(c.savingThrowProficiencies).toEqual([]);
	});
});

describe('skill bonuses (SRD 5.1 skill list)', () => {
	const scores: Scores = { str: 16, dex: 14, con: 12, int: 8, wis: 13, cha: 10 };
	const mods = allModifiers(scores);

	it('uses the governing ability modifier', () => {
		// Athletics = str (+3), not proficient
		expect(skillBonus(scores, mods, 2, 'Athletics', false)).toBe(3);
		// Stealth = dex (+2)
		expect(skillBonus(scores, mods, 2, 'Stealth', false)).toBe(2);
		// Arcana = int (-1)
		expect(skillBonus(scores, mods, 2, 'Arcana', false)).toBe(-1);
	});

	it('adds the proficiency bonus when proficient', () => {
		expect(skillBonus(scores, mods, 2, 'Athletics', true)).toBe(5);
		expect(skillBonus(scores, mods, 3, 'Perception', true)).toBe(4); // wis +1 +3
	});

	it('unknown skills contribute nothing', () => {
		expect(skillBonus(scores, mods, 2, 'Bow Juggling', true)).toBe(2);
	});
});

describe('spell slot management', () => {
	it('longRest resets current slots to the table totals', () => {
		const current = { 1: 0, 2: 1 };
		const totals = { 1: 4, 2: 3 };
		expect(longRest(current, totals)).toEqual({ 1: 4, 2: 3 });
	});

	it('longRest keeps slots with no recorded total', () => {
		expect(longRest({ 1: 1, 3: 2 }, { 1: 4 })).toEqual({ 1: 4, 3: 2 });
	});

	it('clampSlots caps at totals and drops unknown keys', () => {
		expect(clampSlots({ 1: 9, 2: -3 }, { 1: 4, 2: 3 })).toEqual({ 1: 4, 2: 0 });
		expect(clampSlots({ 5: 2 }, { 1: 4 })).toEqual({ 1: 4 });
	});
});

describe('normalizeDraft', () => {
	it('fills fields added after v1', () => {
		const legacy = { name: 'Old Timer', level: 3, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } };
		const d = normalizeDraft(legacy);
		expect(d.skillProficiencies).toEqual([]);
		expect(d.slots).toEqual({});
		expect(d.equipment).toEqual([]);
		expect(d.hpMode).toBe('average');
		expect(d.name).toBe('Old Timer');
	});

	it('keeps complete drafts untouched', () => {
		const full: CharacterDraft = {
			name: 'x', className: '', classInfo: null, raceName: '', level: 1,
			scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
			hpMode: 'max', armorClass: 15, speed: 30, notes: 'n',
			skillProficiencies: ['Stealth'], slots: { 1: 2 }, equipment: [{ name: 'rope', qty: 1 }]
		};
		expect(normalizeDraft(full)).toEqual(full);
	});
});
