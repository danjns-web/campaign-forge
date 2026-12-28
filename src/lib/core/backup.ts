// Full local-data backup format, validation and merge rules.
// One file covers every Campaign Forge store on this device. Pure functions
// only: storage writes and downloads live in the stores/UI layers.

import {
	ABILITY_KEYS,
	normalizeDraft,
	type Character,
	type CharacterDraft
} from '#lib/core/character.ts';
import type { Campaign, JournalNote } from '#lib/core/campaign.ts';
import type { Combatant, Encounter } from '#lib/core/combat.ts';
import { isCustomKind, type CustomEntry } from '#lib/core/custom.ts';
import type { RollMode, RollResult } from '#lib/core/dice.ts';
import {
	MAX_MAP_BACKGROUND_CHARS,
	MAX_MAP_SIZE,
	MAX_TOKEN_IMAGE_CHARS,
	MIN_MAP_SIZE,
	isSrdCondition,
	isTokenSize,
	normalizeBattleMap,
	normalizeDrawing,
	type BattleMap
} from '#lib/core/vtt.ts';

export const BACKUP_FORMAT = 'campaign-forge-backup' as const;
export const BACKUP_VERSION = 1;

export interface BackupSettings {
	/** Local group sync gate; kept so a restore can put the device back as it was. */
	inviteCode: string;
}

export interface BackupData {
	characters: Character[];
	campaigns: Campaign[];
	homebrew: CustomEntry[];
	diceHistory: RollResult[];
	settings: BackupSettings;
	battleMaps: BattleMap[];
}

export interface BackupFile {
	format: typeof BACKUP_FORMAT;
	version: typeof BACKUP_VERSION;
	exportedAt: string;
	appVersion: string;
	data: BackupData;
}

export interface BackupCounts {
	characters: number;
	campaigns: number;
	homebrew: number;
	diceHistory: number;
	battleMaps: number;
	total: number;
}

export interface MergeCount {
	added: number;
	updated: number;
	kept: number;
}

export interface MergeStats {
	characters: MergeCount;
	campaigns: MergeCount;
	homebrew: MergeCount;
	diceHistory: MergeCount;
	battleMaps: MergeCount;
}

export class BackupError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'BackupError';
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(label: string, detail: string): never {
	throw new BackupError(`${label} ${detail}`);
}

function requireString(
	value: unknown,
	label: string,
	field: string
): string {
	if (typeof value !== 'string') fail(label, `is missing a valid "${field}".`);
	return value;
}

function requireNumber(
	value: unknown,
	label: string,
	field: string
): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		fail(label, `is missing a valid "${field}".`);
	}
	return value;
}

function requireArray(value: unknown, label: string, field: string): unknown[] {
	if (!Array.isArray(value)) fail(label, `is missing a valid "${field}" list.`);
	return value;
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
	if (!isRecord(value)) fail(label, 'must be an object.');
	return value;
}

function checkWhole(value: unknown, label: string, field: string, min: number, max: number): void {
	if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
		fail(label, `has an invalid "${field}".`);
	}
}

function checkTypes(
	row: Record<string, unknown>,
	label: string,
	fields: string[],
	type: 'string' | 'boolean'
): void {
	for (const field of fields) {
		if (typeof row[field] !== type) fail(label, `has an invalid "${field}".`);
	}
}

/** Fields added for the playable sheet. All optional: older backups have none. */
function checkPlayState(draft: Record<string, unknown>, label: string): void {
	if (draft.currentHp !== undefined && draft.currentHp !== null) {
		checkWhole(draft.currentHp, label, 'currentHp', 0, 9999);
	}
	if (draft.tempHp !== undefined) checkWhole(draft.tempHp, label, 'tempHp', 0, 9999);
	if (draft.hitDiceSpent !== undefined) {
		checkWhole(draft.hitDiceSpent, label, 'hitDiceSpent', 0, 20);
	}
	if (draft.deathSaves !== undefined) {
		const saves = requireRecord(draft.deathSaves, `${label} death saves`);
		checkWhole(saves.successes, `${label} death saves`, 'successes', 0, 3);
		checkWhole(saves.failures, `${label} death saves`, 'failures', 0, 3);
	}
	if (draft.hpRolls !== undefined) {
		const rolls = requireRecord(draft.hpRolls, `${label} rolled HP`);
		for (const [level, die] of Object.entries(rolls)) {
			checkWhole(Number(level), `${label} rolled HP`, 'level', 2, 20);
			checkWhole(die, `${label} rolled HP`, `level ${level}`, 1, 20);
		}
	}
	if (draft.subclass !== undefined) checkTypes(draft, label, ['subclass'], 'string');
	if (draft.concentration !== undefined && draft.concentration !== null) {
		checkTypes(draft, label, ['concentration'], 'string');
	}
	if (draft.arcanaUsed !== undefined) {
		for (const level of requireArray(draft.arcanaUsed, label, 'arcanaUsed')) {
			checkWhole(level, label, 'arcanaUsed', 1, 9);
		}
	}
	if (draft.attacks !== undefined) {
		requireArray(draft.attacks, label, 'attacks').forEach((item, index) => {
			const at = `${label} attack ${index + 1}`;
			const row = requireRecord(item, at);
			checkTypes(row, at, ['id', 'name', 'damageDice', 'damageType', 'versatileDice'], 'string');
			checkTypes(row, at, ['twoHanded', 'ranged', 'finesse', 'proficient'], 'boolean');
			checkWhole(row.magicBonus, at, 'magicBonus', -10, 10);
			if (row.ability !== null && !(ABILITY_KEYS as readonly unknown[]).includes(row.ability)) {
				fail(at, 'has an invalid "ability".');
			}
		});
	}
	if (draft.spells !== undefined) {
		requireArray(draft.spells, label, 'spells').forEach((item, index) => {
			const at = `${label} spell ${index + 1}`;
			const row = requireRecord(item, at);
			checkTypes(row, at, ['slug', 'name'], 'string');
			checkTypes(row, at, ['prepared'], 'boolean');
			checkWhole(row.level, at, 'level', 0, 9);
		});
	}
}

function parseCharacter(value: unknown, label: string): Character {
	const raw = requireRecord(value, label);
	requireString(raw.id, label, 'id');
	requireString(raw.createdAt, label, 'createdAt');
	requireString(raw.updatedAt, label, 'updatedAt');
	const draft = requireRecord(raw.draft, `${label} draft`);
	for (const field of ['name', 'className', 'raceName', 'notes']) {
		if (draft[field] !== undefined && typeof draft[field] !== 'string') {
			fail(`${label} draft`, `has an invalid "${field}".`);
		}
	}
	if (draft.level !== undefined && (typeof draft.level !== 'number' || !Number.isFinite(draft.level))) {
		fail(`${label} draft`, 'has an invalid "level".');
	}
	for (const field of ['armorClass', 'speed']) {
		if (
			draft[field] !== undefined &&
			draft[field] !== null &&
			(typeof draft[field] !== 'number' || !Number.isFinite(draft[field]))
		) {
			fail(`${label} draft`, `has an invalid "${field}".`);
		}
	}
	if (draft.hpMode !== undefined && draft.hpMode !== 'average' && draft.hpMode !== 'max') {
		fail(`${label} draft`, 'has an invalid "hpMode".');
	}
	if (draft.scores !== undefined) {
		const scores = requireRecord(draft.scores, `${label} draft scores`);
		for (const key of ABILITY_KEYS) {
			if (typeof scores[key] !== 'number' || !Number.isFinite(scores[key])) {
				fail(`${label} draft scores`, `has an invalid "${key}".`);
			}
		}
	}
	if (draft.skillProficiencies !== undefined) {
		const skills = requireArray(draft.skillProficiencies, `${label} draft`, 'skillProficiencies');
		if (skills.some((skill) => typeof skill !== 'string')) {
			fail(`${label} draft`, 'has a non-text skill proficiency.');
		}
	}
	if (draft.slots !== undefined) {
		const slots = requireRecord(draft.slots, `${label} draft slots`);
		for (const [key, count] of Object.entries(slots)) {
			if (!/^\d+$/.test(key) || typeof count !== 'number' || !Number.isFinite(count)) {
				fail(`${label} draft slots`, 'has an invalid entry.');
			}
		}
	}
	if (draft.equipment !== undefined) {
		const equipment = requireArray(draft.equipment, `${label} draft`, 'equipment');
		equipment.forEach((item, index) => {
			const row = requireRecord(item, `${label} draft equipment ${index + 1}`);
			requireString(row.name, `${label} draft equipment ${index + 1}`, 'name');
			requireNumber(row.qty, `${label} draft equipment ${index + 1}`, 'qty');
		});
	}
	checkPlayState(draft, `${label} draft`);
	if (draft.classInfo !== undefined && draft.classInfo !== null && !isRecord(draft.classInfo)) {
		fail(`${label} draft`, 'has an invalid "classInfo".');
	}
	return {
		id: raw.id as string,
		createdAt: raw.createdAt as string,
		updatedAt: raw.updatedAt as string,
		draft: normalizeDraft(draft as Partial<CharacterDraft>)
	};
}

function parseNote(value: unknown, label: string): JournalNote {
	const raw = requireRecord(value, label);
	return {
		id: requireString(raw.id, label, 'id'),
		title: requireString(raw.title, label, 'title'),
		body: requireString(raw.body, label, 'body'),
		updatedAt: requireString(raw.updatedAt, label, 'updatedAt')
	};
}

const COMBAT_SOURCES: readonly Combatant['source'][] = [
	'character',
	'monster',
	'custom',
	'manual'
];

function parseCombatant(value: unknown, label: string): Combatant {
	const raw = requireRecord(value, label);
	const source = requireString(raw.source, label, 'source');
	if (!(COMBAT_SOURCES as readonly string[]).includes(source)) {
		fail(label, 'has an unknown combatant source.');
	}
	let hp: Combatant['hp'] = null;
	if (raw.hp !== null) {
		const h = requireRecord(raw.hp, `${label} HP`);
		hp = {
			current: requireNumber(h.current, `${label} HP`, 'current'),
			max: requireNumber(h.max, `${label} HP`, 'max')
		};
	}
	let ac: number | null = null;
	if (raw.ac !== null) ac = requireNumber(raw.ac, label, 'ac');
	if (raw.refId !== null && typeof raw.refId !== 'string') {
		fail(label, 'has an invalid "refId".');
	}
	const conditions = requireArray(raw.conditions, label, 'conditions');
	if (conditions.some((condition) => typeof condition !== 'string')) {
		fail(label, 'has a non-text condition.');
	}
	return {
		id: requireString(raw.id, label, 'id'),
		name: requireString(raw.name, label, 'name'),
		initiative: requireNumber(raw.initiative, label, 'initiative'),
		initiativeMod: requireNumber(raw.initiativeMod, label, 'initiativeMod'),
		hp,
		ac,
		conditions: conditions as string[],
		source: source as Combatant['source'],
		refId: raw.refId as string | null
	};
}

function parseEncounter(value: unknown, label: string): Encounter {
	const raw = requireRecord(value, label);
	const combatants = requireArray(raw.combatants, label, 'combatants').map((entry, index) =>
		parseCombatant(entry, `${label} combatant ${index + 1}`)
	);
	return {
		id: requireString(raw.id, label, 'id'),
		name: requireString(raw.name, label, 'name'),
		round: requireNumber(raw.round, label, 'round'),
		turnIndex: requireNumber(raw.turnIndex, label, 'turnIndex'),
		combatants,
		createdAt: requireString(raw.createdAt, label, 'createdAt'),
		updatedAt: requireString(raw.updatedAt, label, 'updatedAt')
	};
}

function parseCampaign(value: unknown, label: string): Campaign {
	const raw = requireRecord(value, label);
	const characterIds = requireArray(raw.characterIds, label, 'characterIds');
	if (characterIds.some((id) => typeof id !== 'string')) {
		fail(label, 'has a non-text character id.');
	}
	const notes = requireArray(raw.notes, label, 'notes').map((note, index) =>
		parseNote(note, `${label} journal entry ${index + 1}`)
	);
	const encounters = requireArray(raw.encounters, label, 'encounters').map((encounter, index) =>
		parseEncounter(encounter, `${label} encounter ${index + 1}`)
	);
	return {
		id: requireString(raw.id, label, 'id'),
		name: requireString(raw.name, label, 'name'),
		createdAt: requireString(raw.createdAt, label, 'createdAt'),
		updatedAt: requireString(raw.updatedAt, label, 'updatedAt'),
		characterIds: characterIds as string[],
		notes,
		encounters
	};
}

function parseHomebrew(value: unknown, label: string): CustomEntry {
	const raw = requireRecord(value, label);
	const kind = requireString(raw.kind, label, 'kind');
	if (!isCustomKind(kind)) fail(label, 'has an unknown homebrew kind.');
	requireRecord(raw.data, `${label} data`);
	requireString(raw.createdAt, label, 'createdAt');
	requireString(raw.updatedAt, label, 'updatedAt');
	requireString(raw.name, label, 'name');
	const id = requireString(raw.id, label, 'id');
	return { ...(raw as unknown as CustomEntry), id, kind, name: raw.name as string };
}

const ROLL_MODES: readonly RollMode[] = ['normal', 'advantage', 'disadvantage'];

function parseRoll(value: unknown, label: string): RollResult {
	const raw = requireRecord(value, label);
	requireString(raw.notation, label, 'notation');
	const mode = requireString(raw.mode, label, 'mode');
	if (!(ROLL_MODES as readonly string[]).includes(mode)) {
		fail(label, 'has an unknown roll mode.');
	}
	for (const field of ['rolls', 'kept'] as const) {
		const list = requireArray(raw[field], label, field);
		if (list.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
			fail(label, `has a non-numeric "${field}".`);
		}
	}
	requireNumber(raw.modifier, label, 'modifier');
	requireNumber(raw.total, label, 'total');
	requireString(raw.at, label, 'at');
	return raw as unknown as RollResult;
}

function parseMap(value: unknown, label: string): BattleMap {
	const raw = requireRecord(value, label);
	// Validate token metadata before normalization, which upgrades older maps
	// that lack these fields but would otherwise silently drop corrupt values.
	if (raw.tokens !== undefined) {
		const tokens = requireArray(raw.tokens, label, 'tokens');
		tokens.forEach((item, index) => {
			const tokenLabel = `${label} token ${index + 1}`;
			const token = requireRecord(item, tokenLabel);
			if (token.hp !== undefined && token.hp !== null) {
				const hp = requireRecord(token.hp, `${tokenLabel} HP`);
				if (
					!Number.isInteger(hp.max) ||
					(hp.max as number) < 1 ||
					(hp.max as number) > 9999 ||
					!Number.isInteger(hp.current) ||
					(hp.current as number) < 0 ||
					(hp.current as number) > (hp.max as number)
				) {
					fail(`${tokenLabel} HP`, 'has an invalid current/max pair.');
				}
			}
			if (token.conditions !== undefined) {
				const conditions = requireArray(token.conditions, tokenLabel, 'conditions');
				if (conditions.some((condition) => !isSrdCondition(condition))) {
					fail(tokenLabel, 'has an unknown condition.');
				}
			}
			if (token.size !== undefined && !isTokenSize(token.size)) {
				fail(tokenLabel, 'has an unknown size.');
			}
			if (token.image !== undefined && token.image !== null) {
				if (
					typeof token.image !== 'string' ||
					!token.image.startsWith('data:image/') ||
					token.image.length > MAX_TOKEN_IMAGE_CHARS
				) {
					fail(tokenLabel, 'has an invalid image.');
				}
			}
		});
	}
	if (raw.width !== undefined) checkWhole(raw.width, label, 'width', MIN_MAP_SIZE, MAX_MAP_SIZE);
	if (raw.height !== undefined) checkWhole(raw.height, label, 'height', MIN_MAP_SIZE, MAX_MAP_SIZE);
	if (raw.drawings !== undefined) {
		requireArray(raw.drawings, label, 'drawings').forEach((item, index) => {
			if (!normalizeDrawing(item)) fail(`${label} drawing ${index + 1}`, 'is malformed.');
		});
	}
	if (raw.gridVisible !== undefined && typeof raw.gridVisible !== 'boolean') {
		fail(label, 'has an invalid "gridVisible".');
	}
	if (raw.background !== undefined && raw.background !== null) {
		if (
			typeof raw.background !== 'string' ||
			!raw.background.startsWith('data:image/') ||
			raw.background.length > MAX_MAP_BACKGROUND_CHARS
		) {
			fail(label, 'has an invalid background image.');
		}
	}
	const map = normalizeBattleMap(value);
	if (!map) fail(label, 'is not a valid battle map (tokens, fog or fields are malformed).');
	return map;
}

/** Build a versioned backup envelope around a snapshot of the local stores. */
export function buildBackup(
	data: BackupData,
	appVersion: string,
	now: Date = new Date()
): BackupFile {
	return {
		format: BACKUP_FORMAT,
		version: BACKUP_VERSION,
		exportedAt: now.toISOString(),
		appVersion,
		data
	};
}

export function serializeBackup(file: BackupFile): string {
	return JSON.stringify(file, null, 2);
}

/**
 * Parse and fully validate a backup file. Throws BackupError with a readable
 * reason; never returns partially valid data.
 */
export function parseBackup(text: string): BackupFile {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new BackupError('That file is not valid JSON.');
	}
	if (!isRecord(parsed)) throw new BackupError('That file is not a Campaign Forge backup.');
	if (parsed.format !== BACKUP_FORMAT) {
		throw new BackupError(
			'That is not a Campaign Forge backup (homebrew-only exports use the Homebrew page).'
		);
	}
	if (parsed.version !== BACKUP_VERSION) {
		throw new BackupError(
			`Unsupported backup version ${String(parsed.version)}. This app reads version ${BACKUP_VERSION}.`
		);
	}
	const exportedAt = requireString(parsed.exportedAt, 'Backup', 'exportedAt');
	if (Number.isNaN(Date.parse(exportedAt))) {
		throw new BackupError('Backup has an invalid export timestamp.');
	}
	const appVersion = requireString(parsed.appVersion, 'Backup', 'appVersion');
	const data = requireRecord(parsed.data, 'Backup data');
	const characters = requireArray(data.characters, 'Backup data', 'characters');
	const campaigns = requireArray(data.campaigns, 'Backup data', 'campaigns');
	const homebrew = requireArray(data.homebrew, 'Backup data', 'homebrew');
	const diceHistory = requireArray(data.diceHistory, 'Backup data', 'diceHistory');
	const battleMaps = requireArray(data.battleMaps, 'Backup data', 'battleMaps');
	const settings = requireRecord(data.settings, 'Backup settings');
	const inviteCode = requireString(settings.inviteCode, 'Backup settings', 'inviteCode');

	return {
		format: BACKUP_FORMAT,
		version: BACKUP_VERSION,
		exportedAt,
		appVersion,
		data: {
			characters: characters.map((item, index) =>
				parseCharacter(item, `Character ${index + 1}`)
			),
			campaigns: campaigns.map((item, index) => parseCampaign(item, `Campaign ${index + 1}`)),
			homebrew: homebrew.map((item, index) => parseHomebrew(item, `Homebrew ${index + 1}`)),
			diceHistory: diceHistory.map((item, index) => parseRoll(item, `Dice roll ${index + 1}`)),
			settings: { inviteCode },
			battleMaps: battleMaps.map((item, index) => parseMap(item, `Battle map ${index + 1}`))
		}
	};
}

export function backupCounts(data: BackupData): BackupCounts {
	const counts = {
		characters: data.characters.length,
		campaigns: data.campaigns.length,
		homebrew: data.homebrew.length,
		diceHistory: data.diceHistory.length,
		battleMaps: data.battleMaps.length
	};
	return { ...counts, total: Object.values(counts).reduce((sum, n) => sum + n, 0) };
}

interface CollectionMerge<T> {
	items: T[];
	added: number;
	updated: number;
	kept: number;
}

function mergeCollection<T extends { id: string; updatedAt: string }>(
	local: T[],
	incoming: T[]
): CollectionMerge<T> {
	const byId = new Map(local.map((item) => [item.id, item]));
	let added = 0;
	let updated = 0;
	let kept = 0;
	for (const item of incoming) {
		const current = byId.get(item.id);
		if (!current) {
			byId.set(item.id, item);
			added++;
		} else if (item.updatedAt > current.updatedAt) {
			byId.set(item.id, item);
			updated++;
		} else {
			kept++;
		}
	}
	return {
		items: [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
		added,
		updated,
		kept
	};
}

function rollKey(roll: RollResult): string {
	return [roll.at, roll.notation, roll.mode, roll.modifier, roll.rolls.join(',')].join('|');
}

/**
 * Merge a backup into current data without deleting anything. Records with
 * the same id keep whichever updatedAt is newer; local wins ties. Dice history
 * is unioned by roll fingerprint and capped at 100. Settings keep the local
 * invite code unless it is empty.
 */
export function mergeBackupData(
	current: BackupData,
	incoming: BackupData
): { data: BackupData; stats: MergeStats } {
	const characters = mergeCollection(current.characters, incoming.characters);
	const campaigns = mergeCollection(current.campaigns, incoming.campaigns);
	const homebrew = mergeCollection(current.homebrew, incoming.homebrew);
	const battleMaps = mergeCollection(current.battleMaps, incoming.battleMaps);

	const rolls = [...current.diceHistory];
	const seen = new Set(rolls.map(rollKey));
	let addedRolls = 0;
	let keptRolls = 0;
	for (const roll of incoming.diceHistory) {
		const key = rollKey(roll);
		if (seen.has(key)) {
			keptRolls++;
			continue;
		}
		seen.add(key);
		rolls.push(roll);
		addedRolls++;
	}
	const diceHistory = rolls.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);

	return {
		data: {
			characters: characters.items,
			campaigns: campaigns.items,
			homebrew: homebrew.items,
			diceHistory,
			settings: {
				inviteCode: current.settings.inviteCode || incoming.settings.inviteCode
			},
			battleMaps: battleMaps.items
		},
		stats: {
			characters: { added: characters.added, updated: characters.updated, kept: characters.kept },
			campaigns: { added: campaigns.added, updated: campaigns.updated, kept: campaigns.kept },
			homebrew: { added: homebrew.added, updated: homebrew.updated, kept: homebrew.kept },
			diceHistory: { added: addedRolls, updated: 0, kept: keptRolls },
			battleMaps: { added: battleMaps.added, updated: battleMaps.updated, kept: battleMaps.kept }
		}
	};
}
