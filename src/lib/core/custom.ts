// Homebrew custom content: the group's own monsters, NPCs and items.
// Stored per-device (localStorage) until the sync backend returns; the
// export/import helpers let a DM hand stat blocks to the table as JSON.
// SRD content stays read-only; nothing here touches it.

import { ABILITY_KEYS, abilityModifier, type AbilityKey } from '#lib/core/character.ts';

export type CustomKind = 'monster' | 'npc' | 'item';

export const CUSTOM_KINDS: { key: CustomKind; label: string; plural: string; icon: string }[] = [
	{ key: 'monster', label: 'Monster', plural: 'Monsters', icon: 'sword' },
	{ key: 'npc', label: 'NPC', plural: 'NPCs', icon: 'shield' },
	{ key: 'item', label: 'Item', plural: 'Items', icon: 'flask' }
];

export function isCustomKind(value: string): value is CustomKind {
	return CUSTOM_KINDS.some((k) => k.key === value);
}

export interface CustomAction {
	name: string;
	desc: string;
}

/** Shared shape for creature-ish custom content (monster or NPC). */
export interface CustomCreatureData {
	type: string;
	subtype: string;
	alignment: string;
	armorClass: number | null;
	armorDesc: string;
	hitPoints: number | null;
	hitDice: string;
	/** monster only; "" for NPCs */
	challengeRating: string;
	strength: number;
	dexterity: number;
	constitution: number;
	intelligence: number;
	wisdom: number;
	charisma: number;
	senses: string;
	languages: string;
	actions: CustomAction[];
	desc: string;
}

export interface CustomItemData {
	rarity: string;
	attunement: boolean;
	category: string;
	desc: string;
}

export type CustomData = CustomCreatureData | CustomItemData;

export interface CustomEntry {
	id: string;
	kind: CustomKind;
	name: string;
	createdAt: string;
	updatedAt: string;
	data: CustomData;
}

export function emptyCreatureData(): CustomCreatureData {
	return {
		type: '',
		subtype: '',
		alignment: '',
		armorClass: null,
		armorDesc: '',
		hitPoints: null,
		hitDice: '',
		challengeRating: '',
		strength: 10,
		dexterity: 10,
		constitution: 10,
		intelligence: 10,
		wisdom: 10,
		charisma: 10,
		senses: '',
		languages: '',
		actions: [{ name: '', desc: '' }],
		desc: ''
	};
}

export function emptyItemData(): CustomItemData {
	return { rarity: '', attunement: false, category: '', desc: '' };
}

export function newCustomEntry(kind: CustomKind, name: string, data: CustomData): CustomEntry {
	const now = new Date().toISOString();
	return {
		id: crypto.randomUUID(),
		kind,
		name: name.trim(),
		createdAt: now,
		updatedAt: now,
		data
	};
}

const CREATURE_ABILITY_FIELDS: { field: keyof CustomCreatureData; label: string }[] = [
	{ field: 'strength', label: 'Strength' },
	{ field: 'dexterity', label: 'Dexterity' },
	{ field: 'constitution', label: 'Constitution' },
	{ field: 'intelligence', label: 'Intelligence' },
	{ field: 'wisdom', label: 'Wisdom' },
	{ field: 'charisma', label: 'Charisma' }
];

/** Field validation; returns a list of human problems (empty = valid). */
export function validateCustom(kind: CustomKind, name: string, data: CustomData): string[] {
	const issues: string[] = [];
	if (!name.trim()) issues.push('Give it a name.');
	if (kind === 'item') {
		const d = data as CustomItemData;
		if (!d.desc.trim()) issues.push('Items need at least a short description.');
		return issues;
	}
	const d = data as CustomCreatureData;
	for (const { field, label } of CREATURE_ABILITY_FIELDS) {
		const v = d[field];
		if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 30) {
			issues.push(`Ability "${label}" must be a number between 1 and 30.`);
		}
	}
	if (d.armorClass !== null && (!Number.isFinite(d.armorClass) || d.armorClass < 0 || d.armorClass > 40)) {
		issues.push('Armor class must be between 0 and 40 (or left empty).');
	}
	if (d.hitPoints !== null && (!Number.isFinite(d.hitPoints) || d.hitPoints < 0)) {
		issues.push('Hit points must be zero or more (or left empty).');
	}
	if (kind === 'monster' && !d.actions.some((a) => a.name.trim() || a.desc.trim())) {
		issues.push('Monsters need at least one action.');
	}
	return issues;
}

/** Merge imported entries into the local list: same id -> newer wins. */
export function mergeCustom(local: CustomEntry[], incoming: CustomEntry[]): CustomEntry[] {
	const byId = new Map(local.map((e) => [e.id, e]));
	for (const inc of incoming) {
		const cur = byId.get(inc.id);
		if (!cur || inc.updatedAt > cur.updatedAt) byId.set(inc.id, inc);
	}
	return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export interface CustomExport {
	format: 'campaign-forge-homebrew';
	version: 1;
	exportedAt: string;
	entries: CustomEntry[];
}

export function serializeCustom(entries: CustomEntry[]): string {
	const payload: CustomExport = {
		format: 'campaign-forge-homebrew',
		version: 1,
		exportedAt: new Date().toISOString(),
		entries
	};
	return JSON.stringify(payload, null, 2);
}

/** Parse an exported file. Throws with a readable reason when invalid. */
export function parseCustomImport(text: string): CustomEntry[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error('That file is not valid JSON.');
	}
	const obj = parsed as Partial<CustomExport>;
	if (obj?.format !== 'campaign-forge-homebrew' || !Array.isArray(obj.entries)) {
		throw new Error('That is not a Campaign Forge homebrew export.');
	}
	const out: CustomEntry[] = [];
	for (const e of obj.entries) {
		if (
			!e ||
			typeof e.id !== 'string' ||
			typeof e.name !== 'string' ||
			!isCustomKind((e as CustomEntry).kind) ||
			typeof (e as CustomEntry).data !== 'object'
		) {
			continue; // skip junk rows, keep the rest
		}
		out.push(e as CustomEntry);
	}
	if (out.length === 0) throw new Error('The export contained no usable entries.');
	return out;
}

// ---- statblock view model (shared by SRD monsters and custom creatures) ----

export interface StatblockAbility {
	key: AbilityKey;
	label: string;
	score: number;
	mod: number;
}

export interface StatblockSection {
	heading: string;
	items: { name: string; text: string }[];
}

export interface StatblockProps {
	name: string;
	metaLine: string;
	hpLine: string;
	acLine: string | null;
	speedLine: string | null;
	custom: boolean;
	abilities: StatblockAbility[];
	senses: string;
	languages: string;
	sections: StatblockSection[];
}

export function abilityView(scores: Record<AbilityKey, number>, labels: Record<AbilityKey, string>): StatblockAbility[] {
	return ABILITY_KEYS.map((k) => ({
		key: k,
		label: labels[k],
		score: scores[k],
		mod: abilityModifier(scores[k])
	}));
}

export function formatMod(mod: number): string {
	return mod >= 0 ? `+${mod}` : `${mod}`;
}

/** View props for a custom monster or NPC rendered on the parchment statblock. */
export function statblockPropsFromCustom(entry: CustomEntry, abilityLabels: Record<AbilityKey, string>): StatblockProps {
	const d = entry.data as CustomCreatureData;
	const metaParts: string[] = [];
	if (entry.kind === 'npc') {
		metaParts.push(d.type || 'NPC');
		if (d.subtype) metaParts.push(`(${d.subtype})`);
	} else {
		if (d.type) metaParts.push(d.type);
		if (d.subtype) metaParts.push(`(${d.subtype})`);
	}
	if (d.alignment) metaParts.push(d.alignment);

	const hpLine = d.hitPoints !== null
		? `${d.hitPoints}${d.hitDice ? ` (${d.hitDice})` : ''} hit points`
		: 'hit points unknown';

	const acLine =
		d.armorClass !== null ? `${d.armorClass}${d.armorDesc ? ` (${d.armorDesc})` : ''} armor class` : null;

	const sections: StatblockSection[] = [];
	const actions = d.actions.filter((a) => a.name.trim() || a.desc.trim());
	if (actions.length) {
		sections.push({ heading: 'Actions', items: actions.map((a) => ({ name: a.name, text: a.desc })) });
	}
	if (d.desc.trim()) {
		sections.push({ heading: 'Description', items: [{ name: '', text: d.desc }] });
	}

	return {
		name: entry.name,
		metaLine: metaParts.join(' '),
		hpLine,
		acLine,
		speedLine: null,
		custom: true,
		abilities: abilityView(
			{
				str: d.strength,
				dex: d.dexterity,
				con: d.constitution,
				int: d.intelligence,
				wis: d.wisdom,
				cha: d.charisma
			},
			abilityLabels
		),
		senses: d.senses,
		languages: d.languages,
		sections
	};
}