// Real SRD records for tests, read straight from data-src/.
import { readFileSync } from 'node:fs';
import { classInfoFromSrd, normalizeDraft } from '#lib/core/character.ts';
import type { CharacterDraft, SrdClassRecord } from '#lib/core/character.ts';
import { parseClassTable } from '#lib/core/class-tables.ts';
import type { SrdSpellRecord, SrdWeaponRecord } from '#lib/core/srd.ts';

function results<T>(name: string): T[] {
	const file = new URL(`../../data-src/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')).results as T[];
}

export const CLASSES = results<SrdClassRecord>('classes');
export const SPELLS = results<SrdSpellRecord>('spells');
export const WEAPONS = results<SrdWeaponRecord>('weapons');

export const classRecord = (name: string) => CLASSES.find((c) => c.name === name)!;
export const classTable = (name: string) => parseClassTable(classRecord(name).table as string);
export const classDesc = (name: string) => classRecord(name).desc as string;
export const weapon = (name: string) => WEAPONS.find((w) => w.name === name)!;
export const spell = (name: string) => SPELLS.find((s) => s.name === name)!;

/** A character of a real SRD class with 14 in everything (+2) unless changed. */
export function hero(className: string, level: number, more: Partial<CharacterDraft> = {}): CharacterDraft {
	return normalizeDraft({
		name: 'Test',
		className,
		classInfo: classInfoFromSrd(classRecord(className)),
		level,
		scores: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 },
		...more
	});
}
