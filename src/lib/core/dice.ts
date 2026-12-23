// Dice engine: notation parsing and rolling.
// Pure functions, RNG injected so everything is testable.
// Notation supported (SRD-style simple dice): [count]d[sides][+/-mod]
// e.g. "d20", "2d6+3", "1d100-2", "4d6" (4d6 drop lowest is a helper below).

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export interface DiceTerm {
	count: number;
	sides: number;
	modifier: number;
	notation: string;
}

export interface RollResult {
	notation: string;
	mode: RollMode;
	/** every die rolled, in order */
	rolls: number[];
	/** for advantage/disadvantage: the single kept die */
	kept: number[];
	modifier: number;
	total: number;
	at: string;
}

export type Rng = () => number;

export const MATH_RNG: Rng = Math.random;

const MAX_COUNT = 100;
const MAX_SIDES = 1001;

/** Parse dice notation. Throws on invalid input. */
export function parseNotation(input: string): DiceTerm {
	const notation = input.trim().toLowerCase().replace(/\s+/g, '');
	const m = /^(\d{1,3})?d(\d{1,4})([+-]\d{1,4})?$/.exec(notation);
	if (!m) {
		throw new Error(`Invalid dice notation: "${input}"`);
	}
	const count = m[1] === undefined ? 1 : parseInt(m[1], 10);
	const sides = parseInt(m[2], 10);
	const modifier = m[3] === undefined ? 0 : parseInt(m[3], 10);
	if (count < 1 || count > MAX_COUNT) {
		throw new Error(`Dice count must be between 1 and ${MAX_COUNT}`);
	}
	if (sides < 2 || sides > MAX_SIDES) {
		throw new Error(`Die size must be between d2 and d${MAX_SIDES}`);
	}
	return { count, sides, modifier, notation };
}

function rollDie(sides: number, rng: Rng): number {
	return Math.floor(rng() * sides) + 1;
}

/** Roll one term. Advantage/disadvantage only apply to d20 and roll exactly two dice. */
export function rollTerm(term: DiceTerm, mode: RollMode = 'normal', rng: Rng = MATH_RNG): RollResult {
	const rolls: number[] = [];
	let kept: number[] = [];

	if (mode !== 'normal') {
		if (term.sides !== 20 || term.count !== 1) {
			throw new Error('Advantage/disadvantage only apply to a single d20');
		}
		const a = rollDie(20, rng);
		const b = rollDie(20, rng);
		rolls.push(a, b);
		kept = mode === 'advantage' ? [Math.max(a, b)] : [Math.min(a, b)];
	} else {
		for (let i = 0; i < term.count; i++) {
			rolls.push(rollDie(term.sides, rng));
		}
		kept = [...rolls];
	}

	const total = kept.reduce((s, r) => s + r, 0) + term.modifier;
	return {
		notation: term.notation,
		mode,
		rolls,
		kept,
		modifier: term.modifier,
		total,
		at: new Date().toISOString()
	};
}

/** Convenience: parse + roll in one go. */
export function roll(input: string, mode: RollMode = 'normal', rng: Rng = MATH_RNG): RollResult {
	return rollTerm(parseNotation(input), mode, rng);
}

/** Quick rolls other than a single d20 always use a normal roll. */
export function quickRollMode(input: string, mode: RollMode): RollMode {
	const notation = input.trim().toLowerCase().replace(/\s+/g, '');
	return notation === 'd20' ? mode : 'normal';
}

// ---- Dice pool ----
// The picker on /dice: quantity steppers per die type plus a modifier,
// one action rolls every selected die at once.

/** Die sizes the pool picker offers; d100 doubles as percentile. */
export const POOL_SIDES: readonly number[] = [4, 6, 8, 10, 12, 20, 100];

/** Per-die stepper cap for the picker UI. */
export const POOL_MAX_PER_DIE = 20;

export interface PoolDie {
	sides: number;
	count: number;
}

export interface DicePool {
	/** only dice with count > 0, in POOL_SIDES order */
	dice: PoolDie[];
	modifier: number;
}

export interface PoolRollEntry {
	sides: number;
	count: number;
	values: number[];
}

/** A pool roll is a normal RollResult (history and sync compatible)
 *  plus a grouped breakdown for display. */
export interface PoolRollResult extends RollResult {
	entries: PoolRollEntry[];
}

/** Build a pool from per-sides counts (picker state). Zero counts drop out. */
export function poolFromCounts(
	counts: Partial<Record<number, number>>,
	modifier: number
): DicePool {
	const dice: PoolDie[] = [];
	for (const sides of POOL_SIDES) {
		const count = Math.max(0, Math.min(POOL_MAX_PER_DIE, counts[sides] ?? 0));
		if (count > 0) dice.push({ sides, count });
	}
	return { dice, modifier: Math.round(modifier) };
}

/** Compact notation for a pool, e.g. "1d4+2d6+3". Throws when empty. */
export function poolNotation(pool: DicePool): string {
	if (pool.dice.length === 0) {
		throw new Error('Pick at least one die');
	}
	// dice parts joined with "+"; the modifier carries its own sign
	let out = pool.dice.map((d) => `${d.count}d${d.sides}`).join('+');
	if (pool.modifier !== 0) {
		out += `${pool.modifier > 0 ? '+' : ''}${pool.modifier}`;
	}
	return out;
}

/** Roll every selected die at once; each die rolls independently.
 *  Total = sum of all values + modifier. */
export function rollPool(pool: DicePool, rng: Rng = MATH_RNG): PoolRollResult {
	const notation = poolNotation(pool); // throws on an empty pool
	const entries: PoolRollEntry[] = [];
	const rolls: number[] = [];
	for (const d of pool.dice) {
		const values: number[] = [];
		for (let i = 0; i < d.count; i++) {
			const v = rollDie(d.sides, rng);
			values.push(v);
			rolls.push(v);
		}
		entries.push({ sides: d.sides, count: d.count, values });
	}
	const total = rolls.reduce((s, r) => s + r, 0) + pool.modifier;
	return {
		notation,
		mode: 'normal',
		rolls,
		kept: [...rolls],
		entries,
		modifier: pool.modifier,
		total,
		at: new Date().toISOString()
	};
}

/** 4d6 drop lowest, the standard ability score generation method (SRD 5.1). */
export function rollAbilityScore(rng: Rng = MATH_RNG): { rolls: number[]; kept: number[]; total: number } {
	const rolls: number[] = [];
	for (let i = 0; i < 4; i++) rolls.push(rollDie(6, rng));
	const sorted = [...rolls].sort((a, b) => a - b);
	const kept = sorted.slice(1);
	return { rolls, kept, total: kept.reduce((s, r) => s + r, 0) };
}

/** SRD 5.1 standard array. */
export const STANDARD_ARRAY: number[] = [15, 14, 13, 12, 10, 8];
