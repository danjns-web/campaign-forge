import { describe, expect, it } from 'vitest';
import { computeCharacter } from '#lib/core/character.ts';
import {
	applyDamage,
	applyDeathSave,
	applyHealing,
	canImprove,
	canSpendHitDie,
	concentrationDc,
	currentHp,
	finishLongRest,
	finishShortRest,
	hitDiceLeft,
	isAsiLevel,
	levelUp,
	lifeState,
	setHp,
	setTempHp,
	spendHitDie,
	stabilise
} from '#lib/core/play.ts';
import { classTable, hero } from './srd-fixtures.ts';

// Fighter 3, CON +2: (10 + 2) + 2 * (6 + 2) = 28 HP
const fighter = (more = {}) => hero('Fighter', 3, more);
const saves = (successes: number, failures: number) => ({ deathSaves: { successes, failures } });

describe('damage and healing', () => {
	it('starts at full HP when none is recorded', () => {
		expect(currentHp(fighter())).toBe(28);
		expect(currentHp(fighter({ currentHp: 99 }))).toBe(28);
	});

	it('uses temporary HP first', () => {
		const d = applyDamage(fighter({ tempHp: 5 }), 8);
		expect(d.tempHp).toBe(0);
		expect(currentHp(d)).toBe(25);
		const small = applyDamage(fighter({ tempHp: 5 }), 3);
		expect([small.tempHp, currentHp(small)]).toEqual([2, 28]);
	});

	it('never heals above maximum, and stores full HP as null', () => {
		const d = applyHealing(fighter({ currentHp: 20 }), 50);
		expect(currentHp(d)).toBe(28);
		expect(d.currentHp).toBeNull();
	});

	it('replaces temporary HP rather than adding', () => {
		expect(setTempHp(fighter({ tempHp: 5 }), 3).tempHp).toBe(3);
	});

	it('does not change the draft it was given', () => {
		const d = fighter({ tempHp: 5 });
		const copy = structuredClone(d);
		applyDamage(d, 12);
		expect(d).toEqual(copy);
	});

	it('kills outright when the leftover damage reaches maximum HP', () => {
		expect(lifeState(applyDamage(fighter({ currentHp: 10 }), 37))).toBe('dying');
		expect(lifeState(applyDamage(fighter({ currentHp: 10 }), 38))).toBe('dead');
	});

	it('ends concentration at 0 HP and gives the save DC', () => {
		expect(applyDamage(fighter({ concentration: 'Bless' }), 5).concentration).toBe('Bless');
		expect(applyDamage(fighter({ concentration: 'Bless' }), 28).concentration).toBeNull();
		expect([concentrationDc(5), concentrationDc(23)]).toEqual([10, 11]);
	});

	it('leaves a character with no class alone', () => {
		const d = fighter({ classInfo: null });
		expect(applyDamage(d, 5)).toEqual(d);
		expect(lifeState(d)).toBe('up');
	});
});

describe('death saves', () => {
	const down = (s = 0, f = 0) => fighter({ currentHp: 0, ...saves(s, f) });

	it('counts 10 or more as a success and less as a failure', () => {
		expect(applyDeathSave(down(), 10).deathSaves).toEqual({ successes: 1, failures: 0 });
		expect(applyDeathSave(down(), 9).deathSaves).toEqual({ successes: 0, failures: 1 });
	});

	it('natural 1 is two failures and natural 20 restores 1 HP', () => {
		expect(applyDeathSave(down(0, 1), 1).deathSaves.failures).toBe(3);
		const up = applyDeathSave(down(2, 2), 20);
		expect(currentHp(up)).toBe(1);
		expect(up.deathSaves).toEqual({ successes: 0, failures: 0 });
	});

	it('is stable at three successes and dead at three failures', () => {
		expect(lifeState(applyDeathSave(down(2, 2), 15))).toBe('stable');
		expect(lifeState(applyDeathSave(down(2, 2), 5))).toBe('dead');
		expect(lifeState(stabilise(down(1, 2)))).toBe('stable');
	});

	it('only applies while dying', () => {
		expect(applyDeathSave(fighter(), 5)).toEqual(fighter());
		expect(applyDeathSave(down(3, 0), 5).deathSaves).toEqual({ successes: 3, failures: 0 });
	});

	it('damage at 0 HP is a failure, or two from a critical hit', () => {
		expect(applyDamage(down(1, 0), 4).deathSaves).toEqual({ successes: 1, failures: 1 });
		expect(applyDamage(down(), 4, true).deathSaves.failures).toBe(2);
		expect(lifeState(applyDamage(down(), 28))).toBe('dead');
		// a stable character starts again
		expect(applyDamage(down(3, 0), 4).deathSaves).toEqual({ successes: 0, failures: 1 });
	});

	it('resets when HP is regained, but healing does not raise the dead', () => {
		expect(applyHealing(down(2, 2), 3).deathSaves).toEqual({ successes: 0, failures: 0 });
		expect(currentHp(applyHealing(down(0, 3), 3))).toBe(0);
		expect(lifeState(setHp(down(0, 3), 1))).toBe('up');
	});
});

describe('rests', () => {
	it('spends hit dice for the roll plus CON', () => {
		const d = spendHitDie(fighter({ currentHp: 10 }), 6);
		expect(currentHp(d)).toBe(18);
		expect(hitDiceLeft(d)).toBe(2);
	});

	it('never loses HP to a hit die, and stops when none are left', () => {
		const frail = fighter({ currentHp: 5, scores: { str: 10, dex: 10, con: 4, int: 10, wis: 10, cha: 10 } });
		expect(currentHp(spendHitDie(frail, 1))).toBe(5);
		const spent = fighter({ currentHp: 5, hitDiceSpent: 3 });
		expect(canSpendHitDie(spent)).toBe(false);
		expect(spendHitDie(spent, 6)).toEqual(spent);
	});

	it('short rest restores pact slots but not other slots', () => {
		const warlock = hero('Warlock', 5, { slots: { 1: 0 } });
		expect(finishShortRest(warlock, classTable('Warlock')).slots).toEqual({ 1: 2 });
		const wizard = hero('Wizard', 5, { slots: { 1: 0, 2: 1, 3: 0 } });
		expect(finishShortRest(wizard, classTable('Wizard'))).toEqual(wizard);
	});

	it('long rest restores HP, slots and half the hit dice', () => {
		const d = finishLongRest(
			hero('Wizard', 5, { currentHp: 3, tempHp: 4, hitDiceSpent: 5, slots: { 1: 0, 2: 0, 3: 0 }, arcanaUsed: [6] }),
			classTable('Wizard')
		);
		expect(d).toMatchObject({ currentHp: null, tempHp: 0, hitDiceSpent: 3, slots: { 1: 4, 2: 3, 3: 2 }, arcanaUsed: [] });
	});

	it('long rest gives back at least one hit die and never more than were spent', () => {
		expect(finishLongRest(hero('Fighter', 1, { hitDiceSpent: 1 }), null).hitDiceSpent).toBe(0);
		expect(finishLongRest(hero('Fighter', 10, { hitDiceSpent: 2 }), null).hitDiceSpent).toBe(0);
	});

	it('long rest does nothing at 0 HP', () => {
		const d = fighter({ currentHp: 0 });
		expect(finishLongRest(d, null)).toEqual(d);
	});
});

describe('levelUp', () => {
	const none = { hpRoll: null, improvements: [] };

	it('takes the fixed HP and keeps damage already taken', () => {
		const d = levelUp(fighter({ currentHp: 20 }), classTable('Fighter'), none);
		expect(d.level).toBe(4);
		expect(computeCharacter(d).maxHp).toBe(36);
		expect(currentHp(d)).toBe(28);
	});

	it('stores a rolled hit die against its level', () => {
		const d = levelUp(fighter(), classTable('Fighter'), { hpRoll: 9, improvements: [] });
		expect(d.hpRolls).toEqual({ 4: 9 });
		expect(computeCharacter(d).maxHp).toBe(28 + 11);
		expect(currentHp(d)).toBe(39);
	});

	it('does not wake a character at 0 HP', () => {
		expect(currentHp(levelUp(fighter({ currentHp: 0 }), classTable('Fighter'), none))).toBe(0);
	});

	it('applies improvements at the right levels, raising HP for earlier levels too', () => {
		const table = classTable('Fighter');
		expect([3, 4, 5, 6].map((lv) => isAsiLevel(table, lv))).toEqual([false, true, false, true]);
		const d = levelUp(fighter(), table, { hpRoll: null, improvements: ['con', 'con'] });
		expect(d.scores.con).toBe(16);
		expect(computeCharacter(d).maxHp).toBe(13 + 3 * 9);
		// level 5 grants none, so the choice is ignored
		expect(levelUp(d, table, { hpRoll: null, improvements: ['str'] }).scores.str).toBe(14);
	});

	it('caps scores at 20', () => {
		const strong = fighter({ scores: { str: 19, dex: 20, con: 14, int: 10, wis: 10, cha: 10 } });
		expect(canImprove(strong, ['str'])).toBe(true);
		expect(canImprove(strong, ['str', 'str'])).toBe(false);
		expect(canImprove(strong, ['dex'])).toBe(false);
		expect(() =>
			levelUp(strong, classTable('Fighter'), { hpRoll: null, improvements: ['str', 'str'] })
		).toThrow(/above 20/);
	});

	it('adds new slots unspent and leaves spent ones spent', () => {
		const wizard = levelUp(hero('Wizard', 2, { slots: { 1: 1 } }), classTable('Wizard'), none);
		expect(wizard.slots).toEqual({ 1: 2, 2: 2 });
		const warlock = levelUp(hero('Warlock', 1, { slots: { 1: 0 } }), classTable('Warlock'), none);
		expect(warlock.slots).toEqual({ 1: 1 });
	});

	it('stops at 20', () => {
		expect(levelUp(hero('Fighter', 20), classTable('Fighter'), none).level).toBe(20);
	});
});
