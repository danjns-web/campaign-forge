import { describe, expect, it } from 'vitest';
import type { Attack } from '#lib/core/character.ts';
import {
	attackAbility,
	attackBonus,
	attackFromWeapon,
	damageNotation,
	isDamageDice,
	isWeaponProficient,
	rollAttack,
	rollDamage
} from '#lib/core/attacks.ts';
import { classRecord, weapon, WEAPONS } from './srd-fixtures.ts';

const mods = { str: 3, dex: 1, con: 0, int: 0, wis: 0, cha: 0 };
const quick = { ...mods, str: 0, dex: 4 };
const martial = 'Simple weapons, martial weapons';
const from = (name: string, more: Partial<Attack> = {}): Attack => ({
	id: 'x',
	...attackFromWeapon(weapon(name), martial),
	...more
});
/** rng that makes a die of `sides` land on each value in turn */
const dice = (sides: number, ...values: number[]) => () => (values.shift()! - 0.5) / sides;

describe('attackFromWeapon', () => {
	it('reads every SRD weapon without error', () => {
		for (const w of WEAPONS) {
			const a = attackFromWeapon(w, martial);
			expect(isDamageDice(a.damageDice), w.name).toBe(true);
			expect(isDamageDice(a.versatileDice), w.name).toBe(true);
			expect(a.proficient, w.name).toBe(true);
		}
	});

	it('reads versatile, finesse and ranged', () => {
		expect(from('Longsword')).toMatchObject({ damageDice: '1d8', versatileDice: '1d10', ranged: false });
		expect(from('Rapier').finesse).toBe(true);
		expect(from('Longbow').ranged).toBe(true);
	});

	it('matches class weapon proficiencies by category and by name', () => {
		const wizard = classRecord('Wizard').prof_weapons;
		const rogue = classRecord('Rogue').prof_weapons;
		expect(isWeaponProficient(wizard, weapon('Dagger'))).toBe(true);
		expect(isWeaponProficient(wizard, weapon('Crossbow, light'))).toBe(true);
		expect(isWeaponProficient(wizard, weapon('Longsword'))).toBe(false);
		expect(isWeaponProficient(rogue, weapon('Crossbow, hand'))).toBe(true);
		expect(isWeaponProficient(rogue, weapon('Mace'))).toBe(true);
		expect(isWeaponProficient(undefined, weapon('Mace'))).toBe(false);
	});
});

describe('attack numbers', () => {
	it('picks the ability by weapon type', () => {
		expect(attackAbility(from('Longsword'), quick)).toBe('str');
		expect(attackAbility(from('Longbow'), mods)).toBe('dex');
		expect(attackAbility(from('Rapier'), mods)).toBe('str');
		expect(attackAbility(from('Rapier'), quick)).toBe('dex');
		expect(attackAbility(from('Handaxe'), quick)).toBe('str'); // thrown keeps Strength
		expect(attackAbility(from('Longsword', { ability: 'cha' }), mods)).toBe('cha');
	});

	it('adds proficiency and magic', () => {
		expect(attackBonus(from('Longsword'), mods, 2)).toBe(5);
		expect(attackBonus(from('Longsword', { proficient: false, magicBonus: 1 }), mods, 2)).toBe(4);
	});

	it('builds damage for each grip, and doubles dice only on a critical hit', () => {
		expect(damageNotation(from('Longsword', { magicBonus: 1 }), mods)).toBe('1d8+4');
		expect(damageNotation(from('Longsword', { twoHanded: true }), mods)).toBe('1d10+3');
		expect(damageNotation(from('Greatsword'), mods, true)).toBe('4d6+3');
		expect(damageNotation(from('Blowgun'), mods, true)).toBe('1+1');
		expect(damageNotation(from('Net'), mods)).toBeNull();
	});
});

describe('rolling', () => {
	it('flags natural 20 and natural 1 from the kept die', () => {
		const a = from('Longsword');
		const hit = rollAttack(a, mods, 2, 'advantage', 20, dice(20, 4, 20));
		expect(hit).toMatchObject({ critical: true, fumble: false });
		expect(hit.result.total).toBe(25);
		expect(rollAttack(a, mods, 2, 'disadvantage', 20, dice(20, 20, 1)).fumble).toBe(true);
	});

	it('uses a wider critical range when a feature gives one', () => {
		const a = from('Longsword');
		expect(rollAttack(a, mods, 2, 'normal', 20, dice(20, 19)).critical).toBe(false);
		expect(rollAttack(a, mods, 2, 'normal', 19, dice(20, 19)).critical).toBe(true);
	});

	it('rolls damage, flat damage and never below 0', () => {
		expect(rollDamage(from('Longsword'), mods, true, dice(8, 5, 6))).toMatchObject({ rolls: [5, 6], total: 14 });
		expect(rollDamage(from('Blowgun'), mods)).toMatchObject({ rolls: [], total: 2 });
		expect(rollDamage(from('Dagger'), { ...mods, str: -5, dex: -4 }, false, dice(4, 1))?.total).toBe(0);
		expect(rollDamage(from('Net'), mods)).toBeNull();
	});

	it('accepts dice notation only', () => {
		for (const ok of ['1d8', 'd6', '2d6', '1', '']) expect(isDamageDice(ok)).toBe(true);
		for (const bad of ['1d8+2', 'sword', '0d6', '1d1', '-1']) expect(isDamageDice(bad)).toBe(false);
	});
});
