import { describe, expect, it } from 'vitest';
import {
	newEncounter,
	manualCombatant,
	sortCombatants,
	nextTurn,
	prevTurn,
	applyDamage,
	applyHealing,
	isDown,
	rollInitiatives,
	addCombatant,
	removeCombatant,
	patchCombatant,
	resyncTurn,
	activeCombatant,
	type Combatant,
	type Encounter
} from '#lib/core/combat.ts';
import type { Rng } from '#lib/core/dice.ts';

function seqRng(values: number[]): Rng {
	let i = 0;
	return () => values[i++ % values.length];
}

function fighter(name: string, initiative: number, hp = 10): Combatant {
	return {
		id: crypto.randomUUID(),
		name,
		initiative,
		initiativeMod: 0,
		hp: { current: hp, max: hp },
		ac: 16,
		conditions: [],
		source: 'manual',
		refId: null
	};
}

function withCombatants(...list: Combatant[]): Encounter {
	const enc = newEncounter('Test');
	return resyncTurn({ ...enc, combatants: list });
}

describe('initiative order', () => {
	it('sorts highest first', () => {
		const enc = withCombatants(fighter('goblin', 12), fighter('knight', 18), fighter('rogue', 7));
		expect(enc.combatants.map((c) => c.name)).toEqual(['knight', 'goblin', 'rogue']);
	});

	it('keeps insertion order on ties (DM decides, SRD)', () => {
		const enc = withCombatants(fighter('a', 15), fighter('b', 15), fighter('c', 15));
		expect(enc.combatants.map((c) => c.name)).toEqual(['a', 'b', 'c']);
	});

	it('rolls d20 + mod for everyone and resets the turn', () => {
		const enc = withCombatants(fighter('a', 99), fighter('b', 99));
		enc.turnIndex = 1;
		// rng 0.5 -> floor(0.5*20)+1 = 11; rng 0.0 -> 1
		const rolled = rollInitiatives(enc, seqRng([0.5, 0.0]));
		expect(rolled.combatants[0].name).toBe('a');
		expect(rolled.combatants[0].initiative).toBe(11);
		expect(rolled.turnIndex).toBe(0);
		const b = rolled.combatants.find((c) => c.name === 'b');
		expect(b?.initiative).toBe(1);
	});
});

describe('turn order', () => {
	it('advances and wraps with a round bump', () => {
		let enc = withCombatants(fighter('a', 20), fighter('b', 15));
		expect(activeCombatant(enc)?.name).toBe('a');
		enc = nextTurn(enc);
		expect([enc.turnIndex, enc.round]).toEqual([1, 1]);
		enc = nextTurn(enc);
		expect([enc.turnIndex, enc.round]).toEqual([0, 2]);
	});

	it('goes back a step', () => {
		let enc = withCombatants(fighter('a', 20), fighter('b', 15), fighter('c', 10));
		enc = nextTurn(enc);
		enc = nextTurn(enc);
		enc = prevTurn(enc);
		expect(enc.turnIndex).toBe(1);
		enc = prevTurn(enc);
		expect(enc.turnIndex).toBe(0);
	});

	it('is a no-op on an empty encounter', () => {
		const enc = newEncounter('Empty');
		expect(nextTurn(enc).combatants).toHaveLength(0);
		expect(prevTurn(enc).round).toBe(1);
	});
});

describe('damage and healing', () => {
	it('clamps damage at 0 and marks the combatant down', () => {
		const c = fighter('a', 10, 12);
		const hurt = applyDamage(c, 20);
		expect(hurt.hp?.current).toBe(0);
		expect(isDown(hurt)).toBe(true);
	});

	it('clamps healing at max', () => {
		const c = applyDamage(fighter('a', 10, 12), 5);
		expect(applyHealing(c, 99).hp?.current).toBe(12);
	});

	it('leaves HP-less combatants alone', () => {
		const ghost: Combatant = { ...fighter('wisp', 14), hp: null };
		expect(applyDamage(ghost, 5).hp).toBeNull();
		expect(isDown(ghost)).toBe(false);
	});

	it('rounds and ignores negatives', () => {
		const c = fighter('a', 10, 12);
		expect(applyDamage(c, 2.6).hp?.current).toBe(9); // rounds to 3
		expect(applyDamage(c, -5).hp?.current).toBe(12);
	});
});

describe('encounter roster', () => {
	it('adds, patches and removes combatants, keeping order valid', () => {
		let enc = withCombatants(fighter('a', 10));
		const b = manualCombatant('b', 8, 13, 2);
		enc = addCombatant(enc, b);
		expect(enc.combatants.map((c) => c.name)).toEqual(['a', 'b']);
		enc = patchCombatant(enc, b.id, { initiative: 30 });
		expect(enc.combatants[0].name).toBe('b');
		enc = removeCombatant(enc, b.id);
		expect(enc.combatants.map((c) => c.name)).toEqual(['a']);
	});

	it('manual combatants start at 0 initiative until rolled', () => {
		const m = manualCombatant('Tavern keep', 44, 11, 1);
		expect(m.initiative).toBe(0);
		expect(m.hp).toEqual({ current: 44, max: 44 });
		expect(m.source).toBe('manual');
	});

	it('clamps the turn cursor when the list shrinks', () => {
		let enc = withCombatants(fighter('a', 20), fighter('b', 15), fighter('c', 10));
		enc = { ...enc, turnIndex: 2 };
		enc = removeCombatant(enc, enc.combatants[2].id);
		expect(enc.turnIndex).toBe(1);
	});
});