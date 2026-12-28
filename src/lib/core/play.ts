// Play state: hit points, death saves, rests and levelling up. SRD 5.1,
// "Damage and Healing", "Resting" and "Beyond 1st Level". Every function
// returns a new draft and leaves the old one alone, so the sheet can show the
// previous state if a save fails.

import {
	ABILITY_KEYS,
	computeCharacter,
	growSlots,
	type AbilityKey,
	type CharacterDraft,
	type DeathSaves
} from '#lib/core/character.ts';
import { slotsAtLevel, type ClassTable } from '#lib/core/class-tables.ts';

const NO_SAVES: DeathSaves = { successes: 0, failures: 0 };
const STABLE: DeathSaves = { successes: 3, failures: 0 };

export function currentHp(draft: CharacterDraft): number {
	const { maxHp } = computeCharacter(draft);
	return Math.min(draft.currentHp ?? maxHp, maxHp);
}

export type LifeState = 'up' | 'dying' | 'stable' | 'dead';

export function lifeState(draft: CharacterDraft): LifeState {
	if (!draft.classInfo || currentHp(draft) > 0) return 'up';
	if (draft.deathSaves.failures >= 3) return 'dead';
	return draft.deathSaves.successes >= 3 ? 'stable' : 'dying';
}

/** Set current HP. Any HP clears death saves; 0 HP ends concentration. */
export function setHp(draft: CharacterDraft, value: number): CharacterDraft {
	const { maxHp } = computeCharacter(draft);
	const hp = Math.max(0, Math.min(maxHp, Math.floor(value)));
	const wasDown = currentHp(draft) === 0;
	return {
		...draft,
		currentHp: hp === maxHp ? null : hp,
		deathSaves: hp === 0 && wasDown ? draft.deathSaves : NO_SAVES,
		concentration: hp === 0 ? null : draft.concentration
	};
}

/**
 * Take damage: temporary HP goes first. Damage left over after reaching 0 that
 * equals or exceeds maximum HP kills outright. Damage while at 0 HP is a
 * failed death save, or two from a critical hit.
 */
export function applyDamage(draft: CharacterDraft, amount: number, critical = false): CharacterDraft {
	const damage = Math.max(0, Math.floor(amount));
	const state = lifeState(draft);
	const { maxHp } = computeCharacter(draft);
	if (!damage || !maxHp || state === 'dead') return draft;

	const absorbed = Math.min(draft.tempHp, damage);
	const rest = damage - absorbed;
	const next = { ...draft, tempHp: draft.tempHp - absorbed };
	const hp = currentHp(draft);

	if (hp > 0) {
		const hurt = setHp(next, hp - rest);
		return rest - hp >= maxHp ? { ...hurt, deathSaves: { successes: 0, failures: 3 } } : hurt;
	}
	const saves = state === 'stable' ? NO_SAVES : draft.deathSaves;
	const failures = rest >= maxHp ? 3 : Math.min(3, saves.failures + (critical ? 2 : 1));
	return { ...next, deathSaves: { successes: saves.successes, failures } };
}

/** Heal up to maximum. A dead character needs more than healing, so no change. */
export function applyHealing(draft: CharacterDraft, amount: number): CharacterDraft {
	const healed = Math.max(0, Math.floor(amount));
	if (!healed || lifeState(draft) === 'dead') return draft;
	return setHp(draft, currentHp(draft) + healed);
}

/** Temporary HP does not stack, so this replaces what is there. */
export function setTempHp(draft: CharacterDraft, value: number): CharacterDraft {
	return { ...draft, tempHp: Math.max(0, Math.floor(value)) };
}

/** Constitution save DC to keep concentrating: 10 or half the damage, whichever is higher. */
export function concentrationDc(damage: number): number {
	return Math.max(10, Math.floor(damage / 2));
}

/** Apply a death save by its d20 result: 10+ succeeds, 1 fails twice, 20 restores 1 HP. */
export function applyDeathSave(draft: CharacterDraft, natural: number): CharacterDraft {
	if (lifeState(draft) !== 'dying') return draft;
	if (natural === 20) return setHp(draft, 1);
	const { successes, failures } = draft.deathSaves;
	if (natural >= 10) {
		return { ...draft, deathSaves: successes >= 2 ? STABLE : { successes: successes + 1, failures } };
	}
	return {
		...draft,
		deathSaves: { successes, failures: Math.min(3, failures + (natural === 1 ? 2 : 1)) }
	};
}

export function stabilise(draft: CharacterDraft): CharacterDraft {
	return lifeState(draft) === 'dying' ? { ...draft, deathSaves: STABLE } : draft;
}

export function resetDeathSaves(draft: CharacterDraft): CharacterDraft {
	return { ...draft, deathSaves: NO_SAVES };
}

export function hitDiceLeft(draft: CharacterDraft): number {
	return Math.max(0, draft.level - draft.hitDiceSpent);
}

/** Hit dice can be spent while conscious or stable, if any are left. */
export function canSpendHitDie(draft: CharacterDraft): boolean {
	const state = lifeState(draft);
	return !!draft.classInfo && hitDiceLeft(draft) > 0 && (state === 'up' || state === 'stable');
}

/** Spend one hit die in a short rest: regain the roll + CON modifier, never less than 0. */
export function spendHitDie(draft: CharacterDraft, die: number): CharacterDraft {
	if (!canSpendHitDie(draft)) return draft;
	const { modifiers } = computeCharacter(draft);
	return applyHealing({ ...draft, hitDiceSpent: draft.hitDiceSpent + 1 }, die + modifiers.con);
}

/** End a short rest: Pact Magic slots return. Other classes keep their slots as they are. */
export function finishShortRest(draft: CharacterDraft, table: ClassTable | null): CharacterDraft {
	if (!table?.isWarlock) return draft;
	return { ...draft, slots: slotsAtLevel(table, draft.level) };
}

/** Hit dice a long rest gives back: up to half the total, at least one. */
export function hitDiceRegained(draft: CharacterDraft): number {
	return Math.min(draft.hitDiceSpent, Math.max(1, Math.floor(draft.level / 2)));
}

/**
 * Finish a long rest: full HP, all slots, half the hit dice, and temporary HP
 * ends. It needs at least 1 HP at the start, so there is no change at 0.
 */
export function finishLongRest(draft: CharacterDraft, table: ClassTable | null): CharacterDraft {
	if (lifeState(draft) !== 'up') return draft;
	return {
		...draft,
		currentHp: null,
		tempHp: 0,
		deathSaves: NO_SAVES,
		hitDiceSpent: draft.hitDiceSpent - hitDiceRegained(draft),
		slots: slotsAtLevel(table, draft.level),
		arcanaUsed: []
	};
}

export const MAX_LEVEL = 20;
const SCORE_CAP = 20;

export function isAsiLevel(table: ClassTable | null, level: number): boolean {
	return table?.features[level]?.includes('Ability Score Improvement') ?? false;
}

/** Whether these +1s all fit under the cap of 20. */
export function canImprove(draft: CharacterDraft, points: AbilityKey[]): boolean {
	return ABILITY_KEYS.every((k) => {
		const add = points.filter((p) => p === k).length;
		return add === 0 || draft.scores[k] + add <= SCORE_CAP;
	});
}

export interface LevelUpChoice {
	/** hit die result, or null to take the fixed value */
	hpRoll: number | null;
	/** up to two +1s; the same ability twice is a +2 */
	improvements: AbilityKey[];
}

/**
 * Go up one level in the same class. Current HP rises with the maximum (damage
 * already taken stays the same), except at 0 HP, where levelling does not wake
 * anyone up. New spell slots arrive unspent.
 */
export function levelUp(
	draft: CharacterDraft,
	table: ClassTable | null,
	choice: LevelUpChoice
): CharacterDraft {
	if (draft.level >= MAX_LEVEL) return draft;
	const level = draft.level + 1;
	const points = isAsiLevel(table, level) ? choice.improvements.slice(0, 2) : [];
	if (!canImprove(draft, points)) throw new Error('An ability score cannot go above 20.');

	const scores = { ...draft.scores };
	for (const k of points) scores[k] += 1;
	const hpRolls = { ...draft.hpRolls };
	delete hpRolls[level];
	if (choice.hpRoll !== null) hpRolls[level] = choice.hpRoll;

	const next: CharacterDraft = {
		...draft,
		level,
		scores,
		hpRolls,
		slots: growSlots(draft.slots, slotsAtLevel(table, draft.level), slotsAtLevel(table, level))
	};
	const hp = currentHp(draft);
	if (draft.currentHp === null || hp === 0) return next;
	return setHp(next, hp + computeCharacter(next).maxHp - computeCharacter(draft).maxHp);
}
