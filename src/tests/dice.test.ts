import { describe, expect, it } from 'vitest';
import {
	parseNotation,
	rollTerm,
	roll,
	quickRollMode,
	rollAbilityScore,
	rollPool,
	poolFromCounts,
	poolNotation,
	POOL_SIDES,
	POOL_MAX_PER_DIE,
	STANDARD_ARRAY,
	type Rng
} from '#lib/core/dice.ts';

/** Deterministic RNG from a fixed sequence of [0,1) values. */
function seqRng(values: number[]): Rng {
	let i = 0;
	return () => {
		const v = values[i % values.length];
		i++;
		return v;
	};
}

describe('parseNotation', () => {
	it('parses a plain d20', () => {
		expect(parseNotation('d20')).toEqual({ count: 1, sides: 20, modifier: 0, notation: 'd20' });
	});

	it('parses count, sides and positive modifier', () => {
		expect(parseNotation('2d6+3')).toEqual({ count: 2, sides: 6, modifier: 3, notation: '2d6+3' });
	});

	it('parses negative modifier and whitespace/case', () => {
		expect(parseNotation(' 1D100 - 2 ')).toEqual({
			count: 1,
			sides: 100,
			modifier: -2,
			notation: '1d100-2'
		});
	});

	it('rejects invalid notation', () => {
		for (const bad of ['', 'abc', '20', 'd1', 'd0', '-d6', '2d6++3', 'd6d6', '101d6', 'd1002']) {
			expect(() => parseNotation(bad)).toThrow();
		}
	});

	it('rejects out-of-range counts and sides', () => {
		expect(() => parseNotation('101d6')).toThrow(/between 1 and 100/);
		expect(() => parseNotation('d1002')).toThrow(/d2 and d1001/);
	});
});

describe('rollTerm', () => {
	it('rolls within range and applies the modifier', () => {
		const rng = seqRng([0, 0.999, 0.5]);
		const res = rollTerm(parseNotation('2d6+3'), 'normal', rng);
		expect(res.rolls).toEqual([1, 6]); // floor(0*6)+1, floor(0.999*6)+1
		expect(res.kept).toEqual([1, 6]);
		expect(res.total).toBe(10);
		expect(res.mode).toBe('normal');
	});

	it('keeps the higher die on advantage', () => {
		const rng = seqRng([0.1, 0.9]); // rolls 3 and 19
		const res = rollTerm(parseNotation('d20'), 'advantage', rng);
		expect(res.rolls).toEqual([3, 19]);
		expect(res.kept).toEqual([19]);
		expect(res.total).toBe(19);
	});

	it('keeps the lower die on disadvantage', () => {
		const rng = seqRng([0.9, 0.1]);
		const res = rollTerm(parseNotation('d20'), 'disadvantage', rng);
		expect(res.rolls).toEqual([19, 3]);
		expect(res.kept).toEqual([3]);
		expect(res.total).toBe(3);
	});

	it('applies modifier on top of the kept die', () => {
		const rng = seqRng([0.0, 0.5]);
		const res = rollTerm(parseNotation('d20+5'), 'advantage', rng);
		expect(res.kept).toEqual([11]);
		expect(res.total).toBe(16);
	});

	it('refuses advantage on non-d20 terms', () => {
		expect(() => rollTerm(parseNotation('2d6'), 'advantage')).toThrow(/single d20/);
		expect(() => rollTerm(parseNotation('d6'), 'disadvantage')).toThrow(/single d20/);
	});

	it('roll() is parse + roll', () => {
		const res = roll('1d4', 'normal', seqRng([0.99]));
		expect(res.total).toBe(4);
	});
});

describe('quickRollMode', () => {
	it('keeps the selected mode for a single d20', () => {
		expect(quickRollMode('d20', 'normal')).toBe('normal');
		expect(quickRollMode(' D 20 ', 'advantage')).toBe('advantage');
		expect(quickRollMode('d20', 'disadvantage')).toBe('disadvantage');
	});

	it('always uses normal mode for other quick rolls', () => {
		for (const notation of ['d4', 'd6', 'd8', 'd10', 'd12', 'd100', '2d6+3', '4d6']) {
			expect(quickRollMode(notation, 'advantage')).toBe('normal');
			expect(quickRollMode(notation, 'disadvantage')).toBe('normal');
		}
	});
});

describe('rollAbilityScore', () => {
	it('rolls 4d6 and drops the lowest', () => {
		const rng = seqRng([0, 0.5, 0.25, 0.75]); // rolls 1, 4, 2, 5
		const res = rollAbilityScore(rng);
		expect(res.rolls).toEqual([1, 4, 2, 5]);
		expect(res.kept).toEqual([2, 4, 5]);
		expect(res.total).toBe(11);
	});

	it('total is always within 3..18', () => {
		const rng = seqRng([0.999, 0.999, 0.999, 0.999]);
		expect(rollAbilityScore(rng).total).toBe(18);
		const rng2 = seqRng([0, 0, 0, 0]);
		expect(rollAbilityScore(rng2).total).toBe(3);
	});
});

describe('STANDARD_ARRAY', () => {
	it('is the SRD standard array', () => {
		expect(STANDARD_ARRAY).toEqual([15, 14, 13, 12, 10, 8]);
	});
});

describe('dice pool', () => {
	it('poolFromCounts keeps only picked dice, in canonical order', () => {
		const pool = poolFromCounts({ 6: 2, 4: 1, 20: 0 }, 0);
		expect(pool.dice).toEqual([
			{ sides: 4, count: 1 },
			{ sides: 6, count: 2 }
		]);
	});

	it('poolFromCounts clamps to the stepper cap and rounds the modifier', () => {
		const pool = poolFromCounts({ 20: 999 }, 2.6);
		expect(pool.dice).toEqual([{ sides: 20, count: POOL_MAX_PER_DIE }]);
		expect(pool.modifier).toBe(3);
	});

	it('poolNotation builds picker-style strings', () => {
		expect(poolNotation(poolFromCounts({ 6: 2, 4: 1 }, 3))).toBe('1d4+2d6+3');
		expect(poolNotation(poolFromCounts({ 20: 1 }, -2))).toBe('1d20-2');
		expect(poolNotation(poolFromCounts({ 100: 1 }, 0))).toBe('1d100');
	});

	it('poolNotation throws on an empty pool', () => {
		expect(() => poolNotation(poolFromCounts({}, 0))).toThrow('Pick at least one die');
		expect(() => poolNotation(poolFromCounts({ 6: 0 }, 5))).toThrow('Pick at least one die');
	});

	it('rollPool rolls every die and reports grouped values', () => {
		// dice roll in POOL_SIDES order: the d4 first, then the two d6s
		const rng = seqRng([0.99, 0, 0.5]); // d4:4, d6:1, d6:4
		const res = rollPool(poolFromCounts({ 4: 1, 6: 2 }, 3), rng);
		expect(res.entries).toEqual([
			{ sides: 4, count: 1, values: [4] },
			{ sides: 6, count: 2, values: [1, 4] }
		]);
		expect(res.rolls).toEqual([4, 1, 4]);
		expect(res.total).toBe(12); // 4+1+4+3
		expect(res.notation).toBe('1d4+2d6+3');
	});

	it('rollPool keeps totals within bounds for a full pool', () => {
		const counts: Record<number, number> = {};
		for (const s of POOL_SIDES) counts[s] = POOL_MAX_PER_DIE;
		const res = rollPool(poolFromCounts(counts, 0));
		const dieCount = POOL_SIDES.length * POOL_MAX_PER_DIE;
		expect(res.rolls).toHaveLength(dieCount);
		expect(res.total).toBeGreaterThanOrEqual(dieCount * 1);
		expect(res.total).toBeLessThanOrEqual(dieCount * 100);
	});

	it('rollPool throws on an empty pool', () => {
		expect(() => rollPool(poolFromCounts({}, 0))).toThrow('Pick at least one die');
	});

	it('pool results are plain RollResults for history and sync', () => {
		const res = rollPool(poolFromCounts({ 20: 1 }, 0), seqRng([0.5]));
		expect(res.mode).toBe('normal');
		expect(res.kept).toEqual(res.rolls);
		expect(res.at).toBeTruthy();
	});
});
