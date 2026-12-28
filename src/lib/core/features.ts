// Class and subclass features, read from the SRD class records in the bundle.
// Names come from the class table's Features column and text from the matching
// heading in the record's description. Nothing here is written by hand.

import type { ClassTable } from '#lib/core/class-tables.ts';
import type { SrdArchetype } from '#lib/core/srd.ts';
import { srdSections, type SrdSection } from '#lib/core/srd-text.ts';

export interface Feature {
	level: number;
	name: string;
	/** SRD text, or null when no heading matches the name in the table */
	text: string | null;
}

const key = (name: string): string =>
	name
		.toLowerCase()
		.replace(/\(.*?\)/g, '')
		.replace(/\s+/g, ' ')
		.trim();

/**
 * Text for a feature named in the class table. The table and the headings
 * differ slightly ("Action Surge (one use)", "Signature Spell", "Relentless"),
 * so this tries the name, then the name without "improvement" or "feature",
 * then a plural, then a single heading that starts with it.
 */
export function featureText(sections: SrdSection[], name: string): string | null {
	const full = key(name);
	const base = full.replace(/ (improvements?|feature)$/, '');
	for (const want of [full, base, `${base}s`]) {
		const hits = sections.filter((s) => key(s.title) === want && s.body);
		// Warlock has two "Eldritch Invocations" headings: the rule and the options
		if (hits.length) return hits.map((s) => s.body).join('\n\n');
	}
	const prefixed = sections.filter((s) => s.depth === 3 && key(s.title).startsWith(`${base} `));
	return prefixed.length === 1 ? prefixed[0].body || null : null;
}

/** Features the class table lists between two levels, inclusive. */
export function classFeatures(
	table: ClassTable,
	desc: string | null | undefined,
	from: number,
	to: number
): Feature[] {
	const sections = srdSections(desc);
	const out: Feature[] = [];
	for (let level = from; level <= to; level++) {
		for (const name of table.features[level] ?? []) {
			out.push({ level, name, text: featureText(sections, name) });
		}
	}
	return out;
}

/** Subclasses in the bundled class record. Empty when the bundle has none. */
export function archetypesOf(record: { archetypes?: unknown } | null | undefined): SrdArchetype[] {
	const list = Array.isArray(record?.archetypes) ? record.archetypes : [];
	return list.filter(
		(a): a is SrdArchetype => typeof a?.name === 'string' && typeof a?.desc === 'string'
	);
}

/**
 * Level at which the class picks its subclass: the row whose feature is the
 * singular of subtypes_name ("Martial Archetypes" -> "Martial Archetype").
 */
export function subclassLevel(table: ClassTable, subtypesName: unknown): number | null {
	if (typeof subtypesName !== 'string' || !subtypesName) return null;
	const want = subtypesName.replace(/s$/, '').toLowerCase();
	for (let level = 1; level <= 20; level++) {
		if (table.features[level]?.some((f) => f.toLowerCase() === want)) return level;
	}
	return null;
}

/**
 * Subclass features gained by a level. Each section states its level in the
 * text ("Starting at 7th level"); one that does not arrives with the subclass.
 */
export function subclassFeatures(
	archetype: SrdArchetype,
	pickedAt: number,
	level: number
): Feature[] {
	return srdSections(archetype.desc)
		.map((s) => ({
			level: Number(/\b(\d+)(?:st|nd|rd|th)\b/.exec(s.body)?.[1] ?? pickedAt),
			name: s.title,
			text: s.body
		}))
		.filter((f) => f.level <= level);
}

/**
 * Lowest natural roll that is a critical hit with a weapon: 20, unless a
 * gained feature says otherwise ("weapon attacks score a critical hit on a
 * roll of 19 or 20").
 */
export function weaponCritFrom(features: Feature[]): number {
	return Math.min(
		20,
		...features.map((f) =>
			Number(/weapon attacks score a critical hit on a roll of (\d+)/.exec(f.text ?? '')?.[1] ?? 20)
		)
	);
}
