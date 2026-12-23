// Character sheet auto-calculations.
// Rules source: SRD 5.1 (CC-BY-4.0, Wizards of the Coast). Class data
// (hit dice, saving throw proficiencies) comes from the SRD class records
// fetched by scripts/fetch-srd.mjs, not hardcoded here.

export const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type AbilityKey = (typeof ABILITY_KEYS)[number];

export const ABILITY_LABELS: Record<AbilityKey, string> = {
	str: 'Strength',
	dex: 'Dexterity',
	con: 'Constitution',
	int: 'Intelligence',
	wis: 'Wisdom',
	cha: 'Charisma'
};

/** Field names used for ability scores in SRD monster records. */
export const ABILITY_FIELD_NAMES: Record<AbilityKey, string> = {
	str: 'strength',
	dex: 'dexterity',
	con: 'constitution',
	int: 'intelligence',
	wis: 'wisdom',
	cha: 'charisma'
};

export type Scores = Record<AbilityKey, number>;

/** Ability modifier: floor((score - 10) / 2). SRD 5.1, Using Ability Scores. */
export function abilityModifier(score: number): number {
	return Math.floor((score - 10) / 2);
}

export function allModifiers(scores: Scores): Record<AbilityKey, number> {
	return Object.fromEntries(ABILITY_KEYS.map((k) => [k, abilityModifier(scores[k])])) as Record<
		AbilityKey,
		number
	>;
}

/**
 * Proficiency bonus by character level. SRD 5.1, "Proficiency Bonus":
 * +2 at 1st, rising by +2 at 5th, 9th, 13th and 17th level (max +6).
 */
export function proficiencyBonus(level: number): number {
	const lv = Math.max(1, Math.min(20, Math.floor(level)));
	return 2 + Math.floor((lv - 1) / 4);
}

/** Average of a die, rounded up of half + 1 (d6->4, d8->5, d10->6, d12->7). */
export function averageDieRoll(sides: number): number {
	return Math.floor(sides / 2) + 1;
}

/**
 * Hit points at a level: highest roll at 1st level, then one die per level.
 * mode 'average' uses the SRD's stated average per level when available
 * (srdAverage, parsed from the class record), else averageDieRoll; 'max'
 * uses the die maximum.
 */
export function hitPoints(
	level: number,
	hitDiceSides: number,
	conMod: number,
	mode: 'average' | 'max' = 'average',
	srdAverage?: number | null
): number {
	const lv = Math.max(1, Math.min(20, Math.floor(level)));
	const perLevel =
		mode === 'max' ? hitDiceSides : (srdAverage ?? averageDieRoll(hitDiceSides));
	return hitDiceSides + conMod + (lv - 1) * perLevel;
}

/** Class facts extracted from an SRD class record. */
export interface ClassInfo {
	name: string;
	hitDiceSides: number;
	savingThrowAbilities: AbilityKey[];
	spellcastingAbility: string | null;
	/** SRD-stated average HP per level after 1st, when the record has one. */
	averagePerLevel: number | null;
}

/** Shape of an Open5e/SRD class record (see scripts/fetch-srd.mjs). */
export interface SrdClassRecord {
	name?: string;
	hit_dice?: string;
	/** comma-separated full ability names, e.g. "Strength, Constitution" */
	prof_saving_throws?: string;
	/** full ability name, e.g. "Intelligence", or empty string */
	spellcasting_ability?: string;
	/** e.g. "1d10 (or 6) + your Constitution modifier per fighter level after 1st" */
	hp_at_higher_levels?: string;
	[special: string]: unknown;
}

/** Parse "1d10" style hit dice from an SRD class record. */
export function hitDiceSides(hitDice: string | undefined | null): number {
	const m = /^(\d+)?d(\d+)/.exec((hitDice ?? '').trim().toLowerCase());
	return m ? parseInt(m[2], 10) : 0;
}

const ABILITY_ALIASES: Record<string, AbilityKey> = {
	strength: 'str',
	str: 'str',
	dexterity: 'dex',
	dex: 'dex',
	constitution: 'con',
	con: 'con',
	intelligence: 'int',
	int: 'int',
	wisdom: 'wis',
	wis: 'wis',
	charisma: 'cha',
	cha: 'cha'
};

export function toAbilityKey(value: string): AbilityKey | null {
	return ABILITY_ALIASES[value.trim().toLowerCase()] ?? null;
}

export interface CharacterDraft {
	name: string;
	className: string;
	classInfo: ClassInfo | null;
	raceName: string;
	level: number;
	scores: Scores;
	hpMode: 'average' | 'max';
	armorClass: number | null;
	speed: number | null;
	notes: string;
	/** skills the character is proficient in (chosen at build time) */
	skillProficiencies: string[];
	/** current spell slots per spell level; Warlocks reuse key 1 for pact slots */
	slots: Record<number, number>;
	/** carried gear: free-text rows with quantities */
	equipment: { name: string; qty: number }[];
}

/**
 * Fill in fields added after v1 so characters saved by older builds load
 * cleanly. Mutates nothing; returns a complete draft.
 */
export function normalizeDraft(draft: Partial<CharacterDraft>): CharacterDraft {
	return {
		name: draft.name ?? '',
		className: draft.className ?? '',
		classInfo: draft.classInfo ?? null,
		raceName: draft.raceName ?? '',
		level: draft.level ?? 1,
		scores: draft.scores ?? { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
		hpMode: draft.hpMode ?? 'average',
		armorClass: draft.armorClass ?? null,
		speed: draft.speed ?? null,
		notes: draft.notes ?? '',
		skillProficiencies: draft.skillProficiencies ?? [],
		slots: draft.slots ?? {},
		equipment: draft.equipment ?? []
	};
}

export interface CharacterComputed {
	modifiers: Record<AbilityKey, number>;
	proficiency: number;
	maxHp: number;
	savingThrowProficiencies: AbilityKey[];
	spellcastingAbility: string | null;
}

/** Everything the sheet can derive automatically from the draft. */
export function computeCharacter(draft: CharacterDraft): CharacterComputed {
	const modifiers = allModifiers(draft.scores);
	return {
		modifiers,
		proficiency: proficiencyBonus(draft.level),
		maxHp: draft.classInfo
			? hitPoints(
					draft.level,
					draft.classInfo.hitDiceSides,
					modifiers.con,
					draft.hpMode,
					draft.classInfo.averagePerLevel
				)
			: 0,
		savingThrowProficiencies: draft.classInfo?.savingThrowAbilities ?? [],
		spellcastingAbility: draft.classInfo?.spellcastingAbility ?? null
	};
}

/**
 * Parse the SRD's stated average HP per level from a class record's
 * hp_at_higher_levels, e.g. "1d10 (or 6) + ..." -> 6. Null when absent.
 */
export function srdAveragePerLevel(hpAtHigherLevels: string | undefined | null): number | null {
	const m = /\(or (\d+)\)/.exec(hpAtHigherLevels ?? '');
	return m ? parseInt(m[1], 10) : null;
}

/** Build a ClassInfo from a fetched SRD class record (Open5e shape). */
export function classInfoFromSrd(record: SrdClassRecord | null | undefined): ClassInfo | null {
	if (!record?.name) return null;
	const sides = hitDiceSides(record.hit_dice);
	if (!sides) return null;
	const saves = (record.prof_saving_throws ?? '')
		.split(',')
		.map((s) => toAbilityKey(s))
		.filter((k): k is AbilityKey => k !== null);
	return {
		name: record.name,
		hitDiceSides: sides,
		savingThrowAbilities: saves,
		spellcastingAbility: record.spellcasting_ability?.trim() || null,
		averagePerLevel: srdAveragePerLevel(record.hp_at_higher_levels)
	};
}

export interface Character {
	id: string;
	createdAt: string;
	updatedAt: string;
	draft: CharacterDraft;
}

export function newCharacterId(): string {
	return crypto.randomUUID();
}

// ---- skills (SRD 5.1, "Using a Skill List") ----

/** Skill -> governing ability, straight from the SRD skill list. */
export const SKILL_ABILITIES: Record<string, AbilityKey> = {
	Acrobatics: 'dex',
	'Animal Handling': 'wis',
	Arcana: 'int',
	Athletics: 'str',
	Deception: 'cha',
	History: 'int',
	Insight: 'wis',
	Intimidation: 'cha',
	Investigation: 'int',
	Medicine: 'wis',
	Nature: 'int',
	Perception: 'wis',
	Performance: 'cha',
	Persuasion: 'cha',
	Religion: 'int',
	'Sleight of Hand': 'dex',
	Stealth: 'dex',
	Survival: 'wis'
};

/**
 * Skill bonus = governing ability modifier, plus the proficiency bonus when
 * the character is proficient. Unknown skills fall back to no ability mod.
 */
export function skillBonus(
	scores: Scores,
	modifiers: Record<AbilityKey, number>,
	proficiency: number,
	skill: string,
	proficient: boolean
): number {
	const ability = SKILL_ABILITIES[skill];
	const mod = ability ? modifiers[ability] : 0;
	return mod + (proficient ? proficiency : 0);
}

/**
 * Slot totals for the long rest: reset current slots to the class table's
 * maximums at the character level. Levels with no recorded total are left.
 */
export function longRest(
	current: Record<number, number>,
	totals: Record<number, number>
): Record<number, number> {
	const out: Record<number, number> = { ...current };
	for (const key of Object.keys(totals)) {
		out[Number(key)] = totals[Number(key)];
	}
	return out;
}

/** Clamp current slots into [0, total]; drops keys with no total. */
export function clampSlots(
	current: Record<number, number>,
	totals: Record<number, number>
): Record<number, number> {
	const out: Record<number, number> = {};
	for (const key of Object.keys(totals)) {
		const n = Number(key);
		const max = totals[n];
		const cur = current[n] ?? max;
		out[n] = Math.max(0, Math.min(max, Math.round(cur)));
	}
	return out;
}
