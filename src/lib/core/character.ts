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
 * Hit points at a level: the full die at 1st level, then one die per level,
 * with the Constitution modifier added at every level ("1d10 (or 6) + your
 * Constitution modifier per fighter level after 1st" in the SRD class records).
 * mode 'average' uses the SRD's stated average per level when available
 * (srdAverage, parsed from the class record), else averageDieRoll; 'max'
 * uses the die maximum. A die recorded in `rolls` (keyed by character level)
 * replaces either for that level.
 *
 * Each level adds at least 1. The bundled SRD records state no minimum, so
 * this is an app safeguard rather than a quoted rule: without it a low roll
 * and a negative modifier would make gaining a level lower maximum HP.
 */
export function hitPoints(
	level: number,
	hitDiceSides: number,
	conMod: number,
	mode: 'average' | 'max' = 'average',
	srdAverage?: number | null,
	rolls: Record<number, number> = {}
): number {
	const lv = Math.max(1, Math.min(20, Math.floor(level)));
	const perLevel =
		mode === 'max' ? hitDiceSides : (srdAverage ?? averageDieRoll(hitDiceSides));
	let total = Math.max(1, hitDiceSides + conMod);
	for (let l = 2; l <= lv; l++) total += Math.max(1, (rolls[l] ?? perLevel) + conMod);
	return total;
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
	/** SRD subclasses; absent in bundles built before they were included */
	archetypes?: unknown;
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

/** A weapon or other attack on the sheet, from the SRD table or typed in. */
export interface Attack {
	id: string;
	name: string;
	/** "1d8", a flat "1" (blowgun), or "" when the attack deals no damage */
	damageDice: string;
	damageType: string;
	/** two-handed damage for versatile weapons, else "" */
	versatileDice: string;
	/** versatile weapons only: currently held in two hands */
	twoHanded: boolean;
	ranged: boolean;
	finesse: boolean;
	/** fixed ability, or null to follow the melee/ranged/finesse rules */
	ability: AbilityKey | null;
	proficient: boolean;
	magicBonus: number;
}

/** A spell on the sheet. The text itself stays in the SRD bundle. */
export interface SheetSpell {
	slug: string;
	name: string;
	/** 0 for cantrips */
	level: number;
	prepared: boolean;
}

export interface DeathSaves {
	/** 3 means stable */
	successes: number;
	/** 3 means dead */
	failures: number;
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
	/** current hit points; null means at maximum */
	currentHp: number | null;
	tempHp: number;
	deathSaves: DeathSaves;
	hitDiceSpent: number;
	/** hit die results rolled at level-up, keyed by character level (2 to 20) */
	hpRolls: Record<number, number>;
	/** name of an SRD archetype from the class record, or "" */
	subclass: string;
	attacks: Attack[];
	spells: SheetSpell[];
	/** name of the spell being concentrated on */
	concentration: string | null;
	/** Mystic Arcanum spell levels already cast since the last long rest */
	arcanaUsed: number[];
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A whole number within [min, max], or the fallback when not a number. */
function whole(value: unknown, min: number, max: number, fallback: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
	return Math.max(min, Math.min(max, Math.floor(value)));
}

function text(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

function normalizeAttack(raw: Record<string, unknown>): Attack {
	return {
		id: text(raw.id) || crypto.randomUUID(),
		name: text(raw.name),
		damageDice: text(raw.damageDice),
		damageType: text(raw.damageType),
		versatileDice: text(raw.versatileDice),
		twoHanded: raw.twoHanded === true,
		ranged: raw.ranged === true,
		finesse: raw.finesse === true,
		ability: ABILITY_KEYS.find((k) => k === raw.ability) ?? null,
		proficient: raw.proficient === true,
		magicBonus: whole(raw.magicBonus, -10, 10, 0)
	};
}

function normalizeSpell(raw: Record<string, unknown>): SheetSpell {
	return {
		slug: text(raw.slug),
		name: text(raw.name),
		level: whole(raw.level, 0, 9, 0),
		prepared: raw.prepared === true
	};
}

/**
 * Fill in fields added after v1 so characters saved by older builds load
 * cleanly. The play-state fields are also checked for type, because synced
 * characters arrive without passing through backup validation. Mutates
 * nothing; returns a complete draft.
 */
export function normalizeDraft(draft: Partial<CharacterDraft>): CharacterDraft {
	const saves: Record<string, unknown> = isObject(draft.deathSaves) ? draft.deathSaves : {};
	const level = whole(draft.level, 1, 20, 1);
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
		equipment: (Array.isArray(draft.equipment) ? draft.equipment : [])
			.filter((item) => isObject(item))
			.map((item) => ({
				name: text(item.name),
				qty: Number.isFinite(item.qty) ? item.qty : 1
			})),
		currentHp:
			typeof draft.currentHp === 'number' ? whole(draft.currentHp, 0, 9999, 0) : null,
		tempHp: whole(draft.tempHp, 0, 9999, 0),
		deathSaves: {
			successes: whole(saves.successes, 0, 3, 0),
			failures: whole(saves.failures, 0, 3, 0)
		},
		hitDiceSpent: whole(draft.hitDiceSpent, 0, level, 0),
		hpRolls: Object.fromEntries(
			Object.entries(isObject(draft.hpRolls) ? draft.hpRolls : {})
				.filter(([lv, n]) => Number(lv) >= 2 && Number(lv) <= 20 && whole(n, 1, 20, 0) > 0)
				.map(([lv, n]) => [Number(lv), whole(n, 1, 20, 1)])
		),
		subclass: text(draft.subclass),
		attacks: (Array.isArray(draft.attacks) ? draft.attacks : [])
			.filter((a) => isObject(a))
			.map((a) => normalizeAttack({ ...a })),
		spells: (Array.isArray(draft.spells) ? draft.spells : [])
			.filter((sp) => isObject(sp))
			.map((sp) => normalizeSpell({ ...sp })),
		concentration: text(draft.concentration) || null,
		arcanaUsed: (Array.isArray(draft.arcanaUsed) ? draft.arcanaUsed : []).filter(
			(n) => Number.isInteger(n) && n >= 1 && n <= 9
		)
	};
}

/**
 * Merge characters pulled from sync into the local list: the newer updatedAt
 * wins and local wins ties. Incoming drafts are normalised first, since other
 * devices may run an older build. Records that are not characters are skipped.
 */
export function mergeCharacterLists(local: Character[], incoming: unknown[]): Character[] {
	const byId = new Map(local.map((c) => [c.id, c]));
	for (const value of incoming) {
		if (!isObject(value) || !isObject(value.draft)) continue;
		if (typeof value.id !== 'string' || typeof value.updatedAt !== 'string') continue;
		const inc = value as unknown as Character;
		const current = byId.get(inc.id);
		if (!current || inc.updatedAt > current.updatedAt) {
			byId.set(inc.id, { ...inc, draft: normalizeDraft(inc.draft) });
		}
	}
	return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
					draft.classInfo.averagePerLevel,
					draft.hpRolls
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

/** Passive Perception: 10 + the full Perception skill bonus (SRD 5.1, "Passive Checks"). */
export function passivePerception(draft: CharacterDraft): number {
	const { modifiers, proficiency } = computeCharacter(draft);
	return (
		10 +
		skillBonus(
			draft.scores,
			modifiers,
			proficiency,
			'Perception',
			draft.skillProficiencies.includes('Perception')
		)
	);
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

/**
 * Carry current slots across a level change: spent slots stay spent, and slots
 * the new level adds arrive unspent. A key with no current value counts as full.
 */
export function growSlots(
	current: Record<number, number>,
	before: Record<number, number>,
	after: Record<number, number>
): Record<number, number> {
	const out: Record<number, number> = {};
	for (const key of Object.keys(after).map(Number)) {
		const had = before[key] ?? 0;
		const left = Math.min(current[key] ?? had, had);
		out[key] = Math.max(0, Math.min(after[key], left + after[key] - had));
	}
	return out;
}
