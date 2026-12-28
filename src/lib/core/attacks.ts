// Weapon attacks: SRD 5.1 "Making an Attack", "Damage Rolls" and the weapon
// properties. Dice are rolled by the shared engine in dice.ts.

import { type AbilityKey, type Attack } from '#lib/core/character.ts';
import { MATH_RNG, roll, type RollMode, type RollResult, type Rng } from '#lib/core/dice.ts';
import type { SrdWeaponRecord } from '#lib/core/srd.ts';

type Modifiers = Record<AbilityKey, number>;

export const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** Blank attack for manual entry. */
export function emptyAttack(): Omit<Attack, 'id'> {
	return {
		name: '',
		damageDice: '',
		damageType: '',
		versatileDice: '',
		twoHanded: false,
		ranged: false,
		finesse: false,
		ability: null,
		proficient: true,
		magicBonus: 0
	};
}

/**
 * Whether a class's prof_weapons text covers a weapon, by category ("Simple
 * weapons") or by name ("hand crossbows" for "Crossbow, hand").
 */
export function isWeaponProficient(profWeapons: unknown, weapon: SrdWeaponRecord): boolean {
	if (typeof profWeapons !== 'string') return false;
	const name = weapon.name.toLowerCase().split(', ').reverse().join(' ');
	const category = weapon.category.toLowerCase().split(' ')[0];
	return profWeapons
		.toLowerCase()
		.split(',')
		.map((p) => p.trim())
		.some((p) => p === `${category} weapons` || p.replace(/s$/, '') === name);
}

/** Attack fields for an SRD weapon record. */
export function attackFromWeapon(
	weapon: SrdWeaponRecord,
	profWeapons: unknown
): Omit<Attack, 'id'> {
	const properties = weapon.properties ?? [];
	const versatile = properties.map((p) => /^versatile \((.+)\)$/.exec(p)?.[1]).find(Boolean);
	return {
		...emptyAttack(),
		name: weapon.name,
		damageDice: weapon.damage_dice === '0' ? '' : weapon.damage_dice,
		damageType: weapon.damage_type,
		versatileDice: versatile ?? '',
		ranged: /ranged/i.test(weapon.category),
		finesse: properties.includes('finesse'),
		proficient: isWeaponProficient(profWeapons, weapon)
	};
}

/** Damage the app can roll: "2d6", "d8", a flat "1", or "" for none. */
export function isDamageDice(value: string): boolean {
	const m = /^(?:(\d{0,2})d(\d{1,3})|\d{1,3}|)$/.exec(value.trim().toLowerCase());
	if (!m) return false;
	return m[2] === undefined || (m[1] !== '0' && m[1] !== '00' && Number(m[2]) >= 2);
}

/**
 * Ability used for the attack and damage rolls: Strength for melee, Dexterity
 * for ranged, the better of the two for finesse, unless the attack fixes one.
 */
export function attackAbility(attack: Attack, mods: Modifiers): AbilityKey {
	if (attack.ability) return attack.ability;
	if (attack.finesse) return mods.dex >= mods.str ? 'dex' : 'str';
	return attack.ranged ? 'dex' : 'str';
}

export function attackBonus(attack: Attack, mods: Modifiers, proficiency: number): number {
	return (
		mods[attackAbility(attack, mods)] +
		(attack.proficient ? proficiency : 0) +
		attack.magicBonus
	);
}

/**
 * Damage notation, or null when the attack deals none. A critical hit rolls
 * the damage dice twice; modifiers and flat damage are added once.
 */
export function damageNotation(attack: Attack, mods: Modifiers, critical = false): string | null {
	const base = (
		attack.twoHanded && attack.versatileDice ? attack.versatileDice : attack.damageDice
	)
		.trim()
		.toLowerCase();
	if (!base) return null;
	const [count, sides] = base.includes('d') ? base.split('d') : [base, ''];
	const dice = sides ? `${(Number(count) || 1) * (critical ? 2 : 1)}d${sides}` : base;
	const modifier = mods[attackAbility(attack, mods)] + attack.magicBonus;
	return modifier ? `${dice}${signed(modifier)}` : dice;
}

export interface AttackRoll {
	result: RollResult;
	critical: boolean;
	/** natural 1: a miss whatever the total */
	fumble: boolean;
}

export function rollAttack(
	attack: Attack,
	mods: Modifiers,
	proficiency: number,
	mode: RollMode,
	critFrom = 20,
	rng: Rng = MATH_RNG
): AttackRoll {
	const bonus = attackBonus(attack, mods, proficiency);
	const result = roll(bonus ? `d20${signed(bonus)}` : 'd20', mode, rng);
	return { result, critical: result.kept[0] >= critFrom, fumble: result.kept[0] === 1 };
}

/** Roll damage. A penalty can bring it to 0 but never below. */
export function rollDamage(
	attack: Attack,
	mods: Modifiers,
	critical = false,
	rng: Rng = MATH_RNG
): RollResult | null {
	const notation = damageNotation(attack, mods, critical);
	if (notation === null) return null;
	if (notation.includes('d')) {
		const result = roll(notation, 'normal', rng);
		return { ...result, total: Math.max(0, result.total) };
	}
	// flat damage has no dice to roll
	const modifier = mods[attackAbility(attack, mods)] + attack.magicBonus;
	return {
		notation,
		mode: 'normal',
		rolls: [],
		kept: [],
		modifier,
		total: Math.max(0, parseInt(notation, 10) + modifier),
		at: new Date().toISOString()
	};
}
