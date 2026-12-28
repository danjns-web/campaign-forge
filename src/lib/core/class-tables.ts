// Class tables parsed from the SRD 5.1 class records (Open5e `table` field):
// spell slots per level, cantrips/spells known, and Warlock pact magic.
// The numbers come straight from the SRD tables in the data, nothing is
// invented here. Pure functions + tests.

export interface ClassTable {
	/** character level -> cantrips known (missing levels stay absent/0) */
	cantripsKnown: Record<number, number>;
	/** character level -> spells known (prepared casters have none) */
	spellsKnown: Record<number, number>;
	/** character level -> slots per spell level [1st..9th] (0 = none) */
	slots: Record<number, number[]>;
	/** Warlock pact magic: character level -> { count, slotLevel } */
	pact: Record<number, { count: number; level: number }>;
	isWarlock: boolean;
	/** character level -> feature names from the Features column */
	features: Record<number, string[]>;
}

export function emptyClassTable(): ClassTable {
	return { cantripsKnown: {}, spellsKnown: {}, slots: {}, pact: {}, isWarlock: false, features: {} };
}

function intOrDash(cell: string): number {
	const t = cell.trim();
	if (!t || t === '-' || t === '—' || t === '\u2013') return 0;
	const n = parseInt(t, 10);
	return Number.isFinite(n) ? n : 0;
}

function ordinalLevel(cell: string): number {
	const m = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(cell.trim());
	return m ? parseInt(m[1], 10) : 0;
}

/**
 * Parse the markdown class table from an SRD class record, e.g.
 * `| Level | Proficiency Bonus | Features | Cantrips Known | Spells Known | 1st | ... |`
 * Warlock tables carry `Spell Slots` + `Slot Level` columns instead.
 */
export function parseClassTable(md: string | null | undefined): ClassTable {
	const table = emptyClassTable();
	if (!md) return table;
	const lines = md
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => l.startsWith('|'));
	if (lines.length < 2) return table;

	const splitCells = (line: string): string[] => line.split('|').map((c) => c.trim());
	const header = splitCells(lines[0]);
	const cols = header.map((h) => h.toLowerCase());
	const levelCol = cols.indexOf('level');
	if (levelCol < 0) return table;

	const col = (name: string): number => cols.indexOf(name);
	const cantripsCol = col('cantrips known');
	const spellsKnownCol = col('spells known');
	const featuresCol = col('features');
	const slotsCols: number[] = [];
	for (let lvl = 1; lvl <= 9; lvl++) {
		const i = col(`${lvl}${ordinalSuffix(lvl)}`);
		if (i >= 0) slotsCols.push(i);
	}
	const pactSlotsCol = col('spell slots');
	const pactLevelCol = col('slot level');
	table.isWarlock = pactSlotsCol >= 0 && pactLevelCol >= 0;

	for (const line of lines.slice(1)) {
		if (/^[\|\s:-]+$/.test(line)) continue; // separator row
		const cells = splitCells(line);
		const level = ordinalLevel(cells[levelCol] ?? '');
		if (!level || level < 1 || level > 20) continue;

		if (featuresCol >= 0) {
			table.features[level] = (cells[featuresCol] ?? '')
				.split(',')
				.map((f) => f.trim())
				.filter((f) => f && !/^[-—–]$/.test(f));
		}
		if (cantripsCol >= 0) table.cantripsKnown[level] = intOrDash(cells[cantripsCol] ?? '');
		if (spellsKnownCol >= 0) table.spellsKnown[level] = intOrDash(cells[spellsKnownCol] ?? '');

		if (table.isWarlock) {
			const count = intOrDash(cells[pactSlotsCol] ?? '');
			const slotLevel = ordinalLevel(cells[pactLevelCol] ?? '');
			if (count > 0 && slotLevel > 0) table.pact[level] = { count, level: slotLevel };
		} else if (slotsCols.length) {
			const row: number[] = [];
			for (const i of slotsCols) row.push(intOrDash(cells[i] ?? ''));
			if (row.some((n) => n > 0)) table.slots[level] = row;
		}
	}
	return table;
}

function ordinalSuffix(n: number): string {
	if (n % 100 >= 11 && n % 100 <= 13) return 'th';
	switch (n % 10) {
		case 1:
			return 'st';
		case 2:
			return 'nd';
		case 3:
			return 'rd';
		default:
			return 'th';
	}
}

/**
 * Slot totals for a character level. Full/prepared casters get the row for
 * that level; Warlocks get one pact entry re-used by the UI (key 1 holds the
 * current count, the slot level comes from the table). Non-casters: {}.
 */
export function slotsAtLevel(table: ClassTable | null, level: number): Record<number, number> {
	const out: Record<number, number> = {};
	if (!table) return out;
	if (table.isWarlock) {
		// nearest level at or below, so odd levels still show something
		let lv = level;
		while (lv >= 1 && !table.pact[lv]) lv--;
		const pact = lv >= 1 ? table.pact[lv] : null;
		if (pact) out[1] = pact.count;
		return out;
	}
	const row = table.slots[level] ?? nearestRowBelow(table.slots, level);
	if (row) {
		row.forEach((n, i) => {
			if (n > 0) out[i + 1] = n;
		});
	}
	return out;
}

function nearestRowBelow(slots: Record<number, number[]>, level: number): number[] | null {
	let lv = level - 1;
	while (lv >= 1) {
		if (slots[lv]) return slots[lv];
		lv--;
	}
	return null;
}

/** Pact Magic slot level for a Warlock character level (from the table). */
export function pactSlotLevel(table: ClassTable | null, level: number): number {
	if (!table?.isWarlock) return 0;
	let lv = level;
	while (lv >= 1 && !table.pact[lv]) lv--;
	return lv >= 1 ? table.pact[lv].level : 0;
}

// ---- skill proficiencies ----

import { type AbilityKey } from '#lib/core/character.ts';

/** The 18 skills and their governing ability (SRD 5.1, "Using Ability Scores"). */
export const SKILLS: { name: string; ability: AbilityKey }[] = [
	{ name: 'Acrobatics', ability: 'dex' },
	{ name: 'Animal Handling', ability: 'wis' },
	{ name: 'Arcana', ability: 'int' },
	{ name: 'Athletics', ability: 'str' },
	{ name: 'Deception', ability: 'cha' },
	{ name: 'History', ability: 'int' },
	{ name: 'Insight', ability: 'wis' },
	{ name: 'Intimidation', ability: 'cha' },
	{ name: 'Investigation', ability: 'int' },
	{ name: 'Medicine', ability: 'wis' },
	{ name: 'Nature', ability: 'int' },
	{ name: 'Perception', ability: 'wis' },
	{ name: 'Performance', ability: 'cha' },
	{ name: 'Persuasion', ability: 'cha' },
	{ name: 'Religion', ability: 'int' },
	{ name: 'Sleight of Hand', ability: 'dex' },
	{ name: 'Stealth', ability: 'dex' },
	{ name: 'Survival', ability: 'wis' }
];

export const SKILL_NAMES: string[] = SKILLS.map((s) => s.name);

export interface SkillChoice {
	/** how many the class lets you pick (0 = no choice recorded) */
	count: number;
	/** the skills you may pick from */
	options: string[];
}

const NUMBER_WORDS: Record<string, number> = {
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5
};

/**
 * Parse a class record's prof_skills text, e.g.
 * "Choose two from Arcana, History, Insight, Investigation, Medicine, and Religion"
 * or "Choose any three" (Bard). Handles the Open5e data quirk where
 * "Animal Handling" is split across a comma ("Animal, Handling").
 */
export function parseSkillChoices(text: string | null | undefined): SkillChoice {
	const t = (text ?? '').trim();
	if (!t) return { count: 0, options: [] };
	const lower = t.toLowerCase();

	const anyMatch = /choose any (\w+)/.exec(lower);
	const numMatch = /choose (\w+)/.exec(lower);
	let count = 0;
	if (anyMatch) count = NUMBER_WORDS[anyMatch[1]] ?? 0;
	else if (numMatch) count = NUMBER_WORDS[numMatch[1]] ?? 0;

	let optionText = t;
	const fromMatch = /\bfrom\b[: ]?(.*)$/i.exec(t);
	if (fromMatch) optionText = fromMatch[1];

	const parts = optionText
		.split(/,|\band\b/i)
		.map((s) => s.trim())
		.filter(Boolean);

	// repair "Animal" + "Handling" splits and match against known skills
	const options: string[] = [];
	for (let i = 0; i < parts.length; i++) {
		let name = parts[i];
		if (name.toLowerCase() === 'animal' && (parts[i + 1] ?? '').toLowerCase().startsWith('handling')) {
			name = 'Animal Handling';
			i++;
		}
		const hit = SKILL_NAMES.find((s) => s.toLowerCase() === name.toLowerCase());
		if (hit && !options.includes(hit)) options.push(hit);
	}

	if (count === 0 && options.length === 0) return { count: 0, options: [] };
	// "Choose any N" means any of the full skill list
	if (/choose any/i.test(lower)) return { count, options: SKILL_NAMES };
	return { count, options };
}