// Spellcasting on the sheet: which spells a class can take, what a cast costs,
// and the save DC and attack bonus. SRD 5.1, "Spellcasting", plus the class
// records in the bundle.

import { abilityModifier, proficiencyBonus, toAbilityKey } from '#lib/core/character.ts';
import type { CharacterDraft, SheetSpell } from '#lib/core/character.ts';
import { pactSlotLevel, slotsAtLevel, type ClassTable } from '#lib/core/class-tables.ts';
import type { SrdSpellRecord } from '#lib/core/srd.ts';
import { srdSections } from '#lib/core/srd-text.ts';

export interface CastOption {
	kind: 'slot' | 'arcanum';
	/** key in draft.slots; Warlock pact slots always sit under 1 */
	key: number;
	/** level the spell is cast at */
	level: number;
	left: number;
}

/** Spell levels a Warlock has a Mystic Arcanum for, from the Features column. */
export function arcanumLevels(table: ClassTable | null, level: number): number[] {
	const out: number[] = [];
	for (let lv = 1; lv <= level; lv++) {
		for (const name of table?.features[lv] ?? []) {
			const m = /^Mystic Arcanum \((\d)/.exec(name);
			if (m) out.push(Number(m[1]));
		}
	}
	return out;
}

/** Slots left under a key; a key never written yet counts as full. */
export function slotsLeft(draft: CharacterDraft, totals: Record<number, number>, key: number): number {
	const total = totals[key] ?? 0;
	return Math.max(0, Math.min(total, draft.slots[key] ?? total));
}

/** Every way to cast a spell of this level, spent slots included. Cantrips: none. */
export function castOptions(
	draft: CharacterDraft,
	table: ClassTable | null,
	spellLevel: number
): CastOption[] {
	if (!table || spellLevel < 1) return [];
	const totals = slotsAtLevel(table, draft.level);
	if (table.isWarlock) {
		const out: CastOption[] = [];
		const level = pactSlotLevel(table, draft.level);
		if (level >= spellLevel) {
			out.push({ kind: 'slot', key: 1, level, left: slotsLeft(draft, totals, 1) });
		}
		if (arcanumLevels(table, draft.level).includes(spellLevel)) {
			const left = draft.arcanaUsed.includes(spellLevel) ? 0 : 1;
			out.push({ kind: 'arcanum', key: spellLevel, level: spellLevel, left });
		}
		return out;
	}
	return Object.keys(totals)
		.map(Number)
		.filter((level) => level >= spellLevel)
		.map((level) => ({ kind: 'slot', key: level, level, left: slotsLeft(draft, totals, level) }));
}

/** Highest spell level the character can cast, 0 for cantrips only. */
export function maxSpellLevel(table: ClassTable | null, level: number): number {
	if (!table) return 0;
	const slots = table.isWarlock
		? [pactSlotLevel(table, level)]
		: Object.keys(slotsAtLevel(table, level)).map(Number);
	return Math.max(0, ...slots, ...arcanumLevels(table, level));
}

/**
 * Cast a spell. Pass null for `option` for cantrips and rituals, which spend
 * nothing. A concentration spell replaces the one being held.
 */
export function castSpell(
	draft: CharacterDraft,
	table: ClassTable | null,
	spell: { name: string; concentration: boolean },
	option: CastOption | null
): CharacterDraft {
	const next = { ...draft, concentration: spell.concentration ? spell.name : draft.concentration };
	if (!option) return next;
	if (option.kind === 'arcanum') {
		if (draft.arcanaUsed.includes(option.level)) throw new Error('That Mystic Arcanum is already used.');
		return { ...next, arcanaUsed: [...draft.arcanaUsed, option.level] };
	}
	const left = slotsLeft(draft, slotsAtLevel(table, draft.level), option.key);
	if (left < 1) throw new Error(`No level ${option.level} slots left.`);
	return { ...next, slots: { ...draft.slots, [option.key]: left - 1 } };
}

export interface SpellNumbers {
	modifier: number;
	saveDc: number;
	attackBonus: number;
}

/** Save DC = 8 + proficiency + ability modifier; attack = proficiency + modifier. */
export function spellNumbers(draft: CharacterDraft): SpellNumbers | null {
	const ability = toAbilityKey(draft.classInfo?.spellcastingAbility ?? '');
	if (!ability) return null;
	const modifier = abilityModifier(draft.scores[ability]);
	const proficiency = proficiencyBonus(draft.level);
	return { modifier, saveDc: 8 + proficiency + modifier, attackBonus: proficiency + modifier };
}

export interface CastingRules {
	/** the class prepares a list each day rather than knowing fixed spells */
	prepares: boolean;
	/** preparation counts half the class level (Paladin) */
	halfLevel: boolean;
	rituals: boolean;
	/** rituals work from the spellbook without preparing (Wizard) */
	ritualUnprepared: boolean;
}

/** Read how a class casts from its SRD description. */
export function castingRules(desc: string | null | undefined): CastingRules {
	const body = (title: string): string | undefined =>
		srdSections(desc).find((s) => s.title === title)?.body;
	const preparing = body('Preparing and Casting Spells');
	const ritual = body('Ritual Casting');
	return {
		prepares: preparing !== undefined,
		halfLevel: /half your \w+ level/.test(preparing ?? ''),
		rituals: ritual !== undefined,
		ritualUnprepared: /don.t need to have the spell prepared/.test(ritual ?? '')
	};
}

/** Spells a preparing class can have ready: modifier + level, at least one. */
export function preparedLimit(draft: CharacterDraft, rules: CastingRules): number {
	const modifier = spellNumbers(draft)?.modifier ?? 0;
	return Math.max(1, modifier + (rules.halfLevel ? Math.floor(draft.level / 2) : draft.level));
}

/** SRD spells on a class's list, by spell_lists. */
export function classSpells(spells: SrdSpellRecord[], className: string): SrdSpellRecord[] {
	const want = className.toLowerCase();
	return spells.filter((s) => s.spell_lists?.includes(want));
}

export function toSheetSpell(spell: SrdSpellRecord): SheetSpell {
	return { slug: spell.slug, name: spell.name, level: spell.level_int, prepared: false };
}
