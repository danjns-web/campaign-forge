// SRD data access: types, loaders and search over the static JSON files
// produced by scripts/fetch-srd.mjs from the Open5e API (SRD 5.1, CC-BY-4.0).

export interface SrdMeta {
	source: string;
	sourceUrl: string;
	srdUrl: string;
	license: string;
	licenseUrl: string;
	attribution: string;
	fetchedAt: string;
}

export interface SrdFile<T> {
	meta: SrdMeta;
	count: number;
	results: T[];
}

export interface MonsterEntry {
	slug: string;
	name: string;
	type: string;
	subtype: string;
	alignment: string;
	armor_class: number | null;
	armor_desc: string;
	hit_points: number | null;
	hit_dice: string;
	challenge_rating: string;
	strength: number;
	dexterity: number;
	constitution: number;
	intelligence: number;
	wisdom: number;
	charisma: number;
	senses: string;
	languages: string;
	actions: { name: string; desc: string }[];
	desc: string;
	[special: string]: unknown;
}

export interface SpellEntry {
	slug: string;
	name: string;
	level: number;
	school: { name: string };
	classes: string[];
	desc: string;
	higher_level: string;
	[special: string]: unknown;
}

export interface ClassEntry extends GenericEntry {
	hit_dice: string;
	/** comma-separated full ability names */
	prof_saving_throws: string;
	/** full ability name or empty string */
	spellcasting_ability: string;
	hp_at_1st_level: string;
	hp_at_higher_levels: string;
}

export interface RaceEntry extends GenericEntry {
	speed: { walk: number; [k: string]: number | undefined };
	size: string;
	asi: { attributes: string[]; value: number }[];
	asi_desc: string;
}

export interface GenericEntry {
	slug: string;
	name: string;
	desc?: string;
	[special: string]: unknown;
}

/** Spell fields as they appear in the bundle (Open5e v1 shape). */
export interface SrdSpellRecord extends GenericEntry {
	desc: string;
	higher_level: string;
	level_int: number;
	school: string;
	casting_time: string;
	range: string;
	duration: string;
	components: string;
	material: string;
	can_be_cast_as_ritual: boolean;
	requires_concentration: boolean;
	/** lower-case class names, e.g. ["druid", "wizard"] */
	spell_lists: string[];
}

export interface SrdWeaponRecord extends GenericEntry {
	/** e.g. "Martial Ranged Weapons" */
	category: string;
	damage_dice: string;
	damage_type: string;
	/** e.g. ["finesse", "versatile (1d10)"]; null for the morningstar */
	properties: string[] | null;
}

/** A subclass nested in an SRD class record. */
export interface SrdArchetype {
	name: string;
	slug: string;
	desc: string;
}

export type CategoryKey =
	| 'monsters'
	| 'spells'
	| 'classes'
	| 'races'
	| 'backgrounds'
	| 'feats'
	| 'weapons'
	| 'armor'
	| 'magicitems'
	| 'conditions';

export interface CategoryConfig {
	key: CategoryKey;
	label: string;
	singular: string;
}

export const CATEGORIES: CategoryConfig[] = [
	{ key: 'monsters', label: 'Monsters', singular: 'monster' },
	{ key: 'spells', label: 'Spells', singular: 'spell' },
	{ key: 'classes', label: 'Classes', singular: 'class' },
	{ key: 'races', label: 'Species', singular: 'species' },
	{ key: 'backgrounds', label: 'Backgrounds', singular: 'background' },
	{ key: 'feats', label: 'Feats', singular: 'feat' },
	{ key: 'weapons', label: 'Weapons', singular: 'weapon' },
	{ key: 'armor', label: 'Armor', singular: 'armor' },
	{ key: 'magicitems', label: 'Magic Items', singular: 'magic item' },
	{ key: 'conditions', label: 'Conditions', singular: 'condition' }
];

const cache = new Map<CategoryKey, SrdFile<GenericEntry>>();

interface SrdBundle {
	version: number;
	generatedAt: string;
	files: Record<string, SrdFile<GenericEntry>>;
}

let bundlePromise: Promise<SrdBundle> | null = null;

/**
 * The whole SRD ships as one gzipped, base64-encoded JSON file
 * (static/data-bundle.json, built by scripts/build-data.mjs) so the static
 * host stays inside its size/file-count caps. Decompressed with the native
 * DecompressionStream API (all browsers since 2023).
 */
async function getBundle(): Promise<SrdBundle> {
	if (!bundlePromise) {
		bundlePromise = (async () => {
			const res = await fetch('/data-bundle.json');
			if (!res.ok) throw new Error(`Failed to load data bundle (${res.status})`);
			const payload = (await res.json()) as { gzipBase64?: string };
			if (!payload.gzipBase64) throw new Error('Data bundle has no payload');
			if (typeof DecompressionStream === 'undefined') {
				throw new Error('This browser is too old to open the data bundle');
			}
			const bytes = Uint8Array.from(atob(payload.gzipBase64), (c) => c.charCodeAt(0));
			const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
			const text = await new Response(stream).text();
			return JSON.parse(text) as SrdBundle;
		})().catch((e) => {
			// allow retry after a failed load
			bundlePromise = null;
			throw e;
		});
	}
	return bundlePromise;
}

export async function loadCategory(key: CategoryKey): Promise<SrdFile<GenericEntry>> {
	const hit = cache.get(key);
	if (hit) return hit;
	const bundle = await getBundle();
	const data = bundle.files[key];
	if (!data) throw new Error(`Unknown category: ${key}`);
	cache.set(key, data);
	return data;
}

export function isCategoryKey(value: string): value is CategoryKey {
	return CATEGORIES.some((c) => c.key === value);
}
