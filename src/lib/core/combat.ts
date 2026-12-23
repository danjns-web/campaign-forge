// Combat tracker maths. Pure functions, RNG injected where rolling.
// Initiative follows SRD 5.1: each combatant rolls d20 + Dex modifier,
// highest goes first; the SRD leaves ties to the DM, so equal initiatives
// keep their insertion order (stable sort) instead of inventing a rule.

import type { Rng } from '#lib/core/dice.ts';

export type CombatantSource = 'character' | 'monster' | 'custom' | 'manual';

export interface Combatant {
	id: string;
	name: string;
	/** rolled initiative total (mod included) */
	initiative: number;
	/** d20 + this = initiative; kept for re-rolls */
	initiativeMod: number;
	hp: { current: number; max: number } | null;
	ac: number | null;
	conditions: string[];
	source: CombatantSource;
	/** characters store id, compendium slug, or custom entry id */
	refId: string | null;
}

export interface Encounter {
	id: string;
	name: string;
	round: number;
	/** index into the sorted combatants list */
	turnIndex: number;
	combatants: Combatant[];
	createdAt: string;
	updatedAt: string;
}

export function newCombatantId(): string {
	return crypto.randomUUID();
}

export function newEncounter(name: string): Encounter {
	const now = new Date().toISOString();
	return {
		id: crypto.randomUUID(),
		name: name.trim() || 'Encounter',
		round: 1,
		turnIndex: 0,
		combatants: [],
		createdAt: now,
		updatedAt: now
	};
}

/** Sort by initiative, highest first. Stable: ties keep insertion order. */
export function sortCombatants(list: Combatant[]): Combatant[] {
	return [...list].sort((a, b) => b.initiative - a.initiative);
}

/** Re-sort after initiative changes and clamp the turn cursor into range. */
export function resyncTurn(enc: Encounter): Encounter {
	const combatants = sortCombatants(enc.combatants);
	const turnIndex =
		combatants.length === 0 ? 0 : Math.min(Math.max(0, enc.turnIndex), combatants.length - 1);
	return { ...enc, combatants, turnIndex };
}

export function activeCombatant(enc: Encounter): Combatant | null {
	return enc.combatants[enc.turnIndex] ?? null;
}

/** Advance one step; wrapping to the first combatant bumps the round. */
export function nextTurn(enc: Encounter): Encounter {
	if (enc.combatants.length === 0) return enc;
	const next = enc.turnIndex + 1;
	if (next >= enc.combatants.length) {
		return { ...enc, turnIndex: 0, round: enc.round + 1, updatedAt: new Date().toISOString() };
	}
	return { ...enc, turnIndex: next, updatedAt: new Date().toISOString() };
}

export function prevTurn(enc: Encounter): Encounter {
	if (enc.combatants.length === 0) return enc;
	const prev = enc.turnIndex - 1;
	if (prev < 0) {
		return { ...enc, turnIndex: Math.max(0, enc.combatants.length - 1), updatedAt: new Date().toISOString() };
	}
	return { ...enc, turnIndex: prev, updatedAt: new Date().toISOString() };
}

/** Apply damage, clamped to [0, max]. HP-less combatants are untouched. */
export function applyDamage(c: Combatant, amount: number): Combatant {
	if (!c.hp) return c;
	const current = Math.max(0, c.hp.current - Math.max(0, Math.round(amount)));
	return { ...c, hp: { ...c.hp, current } };
}

/** Apply healing, clamped to max. */
export function applyHealing(c: Combatant, amount: number): Combatant {
	if (!c.hp) return c;
	const current = Math.min(c.hp.max, c.hp.current + Math.max(0, Math.round(amount)));
	return { ...c, hp: { ...c.hp, current } };
}

export function isDown(c: Combatant): boolean {
	return c.hp !== null && c.hp.current <= 0;
}

export function rollInitiatives(enc: Encounter, rng: Rng = Math.random): Encounter {
	const combatants = enc.combatants.map((c) => ({
		...c,
		initiative: Math.floor(rng() * 20) + 1 + c.initiativeMod
	}));
	return resyncTurn({ ...enc, combatants, turnIndex: 0 });
}

export function addCombatant(enc: Encounter, c: Combatant): Encounter {
	return resyncTurn({
		...enc,
		combatants: [...enc.combatants, c],
		updatedAt: new Date().toISOString()
	});
}

export function removeCombatant(enc: Encounter, id: string): Encounter {
	return resyncTurn({
		...enc,
		combatants: enc.combatants.filter((c) => c.id !== id),
		updatedAt: new Date().toISOString()
	});
}

export function patchCombatant(enc: Encounter, id: string, patch: Partial<Combatant>): Encounter {
	return resyncTurn({
		...enc,
		combatants: enc.combatants.map((c) => (c.id === id ? { ...c, ...patch } : c)),
		updatedAt: new Date().toISOString()
	});
}

/** Manual combatant: name + optional HP/AC, initiative 0 until rolled. */
export function manualCombatant(name: string, hpMax: number | null, ac: number | null, initiativeMod = 0): Combatant {
	return {
		id: newCombatantId(),
		name: name.trim() || 'Combatant',
		initiative: 0,
		initiativeMod,
		hp: hpMax && hpMax > 0 ? { current: hpMax, max: hpMax } : null,
		ac,
		conditions: [],
		source: 'manual',
		refId: null
	};
}