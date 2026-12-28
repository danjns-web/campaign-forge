import { describe, expect, it } from 'vitest';
import {
	BACKUP_FORMAT,
	BACKUP_VERSION,
	backupCounts,
	buildBackup,
	mergeBackupData,
	parseBackup,
	serializeBackup,
	type BackupData,
	type BackupFile
} from '#lib/core/backup.ts';
import { normalizeDraft, type Character } from '#lib/core/character.ts';
import type { Campaign } from '#lib/core/campaign.ts';
import { emptyItemData } from '#lib/core/custom.ts';
import type { RollResult } from '#lib/core/dice.ts';
import {
	addToken,
	createBattleMap,
	setFog,
	setTokenConditions,
	setTokenHp,
	type BattleMap
} from '#lib/core/vtt.ts';

const T1 = '2026-12-20T10:00:00.000Z';
const T2 = '2026-12-20T11:00:00.000Z';

function character(id: string, name: string): Character {
	return {
		id,
		createdAt: T1,
		updatedAt: T1,
		draft: normalizeDraft({
			name,
			className: 'Fighter',
			raceName: 'Human',
			level: 3,
			scores: { str: 16, dex: 12, con: 14, int: 10, wis: 11, cha: 8 }
		})
	};
}

function campaign(id: string, name: string): Campaign {
	return {
		id,
		name,
		createdAt: T1,
		updatedAt: T1,
		characterIds: ['hero'],
		notes: [{ id: 'note-1', title: 'Session one', body: 'Met at the mill.', updatedAt: T1 }],
		encounters: [
			{
				id: 'enc-1',
				name: 'Mill rats',
				round: 1,
				turnIndex: 0,
				combatants: [
					{
						id: 'c-1',
						name: 'Hero',
						initiative: 14,
						initiativeMod: 2,
						hp: { current: 24, max: 28 },
						ac: 16,
						conditions: ['Poisoned'],
						source: 'character',
						refId: 'hero'
					}
				],
				createdAt: T1,
				updatedAt: T1
			}
		]
	};
}

function roll(notation: string, at: string, total = 12): RollResult {
	return {
		notation,
		mode: 'normal',
		rolls: [total],
		kept: [total],
		modifier: 0,
		total,
		at
	};
}

function map(id = 'map-1', name = 'The old mill'): BattleMap {
	let map = createBattleMap(name, 'camp-1');
	map = { ...map, id, createdAt: T1, updatedAt: T1 };
	map = addToken(map, { name: 'Brunkli', source: 'character', refId: 'hero' });
	const tokenId = map.tokens[0].id;
	map = setTokenHp(map, tokenId, { current: 18, max: 24 });
	map = setTokenConditions(map, tokenId, ['Prone', 'Poisoned']);
	map = setFog(map, 1, 2, true);
	return { ...map, createdAt: T1, updatedAt: T1, background: 'data:image/webp;base64,AAAA' };
}

function sampleData(): BackupData {
	return {
		characters: [character('hero', 'Brunkli')],
		campaigns: [campaign('camp-1', 'Depths of the Plaguelands')],
		homebrew: [
			{
				id: 'brew-1',
				kind: 'item',
				name: 'Lucky Coin',
				createdAt: T1,
				updatedAt: T1,
				data: {
					...emptyItemData(),
					rarity: 'common',
					desc: 'Always lands on the side you need.'
				}
			}
		],
		diceHistory: [roll('d20', T2, 17), roll('2d6+3', T1, 10)],
		settings: { inviteCode: 'group-secret' },
		battleMaps: [map()]
	};
}

function fileWith(data: BackupData): BackupFile {
	return buildBackup(data, '0.5.0', new Date(T2));
}

function clone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

describe('backup format', () => {
	it('round-trips every store including HP, conditions, fog and background', () => {
		const data = sampleData();
		const file = fileWith(data);
		expect(file.format).toBe(BACKUP_FORMAT);
		expect(file.version).toBe(BACKUP_VERSION);
		expect(file.appVersion).toBe('0.5.0');
		expect(file.exportedAt).toBe(T2);

		const parsed = parseBackup(serializeBackup(file));
		expect(parsed).toEqual(file);
		expect(parsed.data.battleMaps[0].tokens[0].hp).toEqual({ current: 18, max: 24 });
		expect(parsed.data.battleMaps[0].tokens[0].conditions).toEqual(['Poisoned', 'Prone']);
		expect(parsed.data.battleMaps[0].fog).toEqual(['1,2']);
		expect(parsed.data.battleMaps[0].background).toContain('data:image/webp');
	});

	it('counts every record for export and restore previews', () => {
		expect(backupCounts(sampleData())).toEqual({
			characters: 1,
			campaigns: 1,
			homebrew: 1,
			diceHistory: 2,
			battleMaps: 1,
			total: 6
		});
	});

	it('upgrades a v4 backup map without HP, conditions or background', () => {
		const data = sampleData();
		const rawMap = clone(data.battleMaps[0]) as unknown as Record<string, unknown>;
		delete rawMap.background;
		const rawToken = (rawMap.tokens as Record<string, unknown>[])[0];
		delete rawToken.hp;
		delete rawToken.conditions;
		const raw = {
			...fileWith({ ...data, battleMaps: [rawMap as unknown as BattleMap] })
		};
		const parsed = parseBackup(JSON.stringify(raw));
		expect(parsed.data.battleMaps[0].background).toBeNull();
		expect(parsed.data.battleMaps[0].tokens[0].hp).toBeNull();
		expect(parsed.data.battleMaps[0].tokens[0].conditions).toEqual([]);
	});

	it('accepts an old 8 by 8 backup map and a new sized map with drawings', () => {
		const data = sampleData();
		const oldMap = clone(data.battleMaps[0]) as unknown as Record<string, unknown>;
		delete oldMap.width;
		delete oldMap.height;
		delete oldMap.drawings;
		delete oldMap.schemaVersion;
		delete oldMap.gridVisible;
		const oldToken = (oldMap.tokens as Record<string, unknown>[])[0];
		delete oldToken.size;
		delete oldToken.image;
		const oldParsed = parseBackup(
			JSON.stringify(fileWith({ ...data, battleMaps: [oldMap as unknown as BattleMap] }))
		);
		expect(oldParsed.data.battleMaps[0].width).toBe(8);
		expect(oldParsed.data.battleMaps[0].tokens[0].size).toBe('medium');
		expect(oldParsed.data.battleMaps[0].drawings).toEqual([]);

		const sized = {
			...createBattleMap('Long hall', 'camp-1', 30, 20),
			id: 'map-30',
			createdAt: T1,
			updatedAt: T1,
			drawings: [
				{
					id: 'label-1',
					kind: 'text' as const,
					color: '#d9a648',
					hidden: false,
					x: 2,
					y: 3,
					text: 'Gate'
				}
			]
		};
		const parsed = parseBackup(serializeBackup(fileWith({ ...data, battleMaps: [sized] })));
		expect(parsed.data.battleMaps[0].width).toBe(30);
		expect(parsed.data.battleMaps[0].height).toBe(20);
		expect(parsed.data.battleMaps[0].drawings[0]).toMatchObject({ kind: 'text', text: 'Gate' });
	});
});

describe('playable sheet fields in backups', () => {
	const NEW_FIELDS = [
		'currentHp', 'tempHp', 'deathSaves', 'hitDiceSpent', 'hpRolls',
		'subclass', 'attacks', 'spells', 'concentration', 'arcanaUsed'
	] as const;

	it('loads a backup made before the playable sheet with nothing lost', () => {
		const file = clone(fileWith(sampleData()));
		const old = file.data.characters[0].draft as unknown as Record<string, unknown>;
		for (const field of NEW_FIELDS) delete old[field];
		old.notes = 'Owes Mabel 5 gp';
		old.slots = { 1: 2 };
		old.equipment = [{ name: 'Rope', qty: 2 }];
		const parsed = parseBackup(JSON.stringify(file)).data.characters[0].draft;
		expect(parsed).toMatchObject(old);
		expect(parsed.currentHp).toBeNull();
		expect(parsed.attacks).toEqual([]);
	});

	const played = () => {
		const file = clone(fileWith(sampleData()));
		Object.assign(file.data.characters[0].draft, {
			currentHp: 7, tempHp: 2, deathSaves: { successes: 1, failures: 0 }, hitDiceSpent: 1,
			hpRolls: { 2: 8 }, subclass: 'Champion', concentration: 'Bless', arcanaUsed: [6],
			attacks: [{
				id: 'a1', name: 'Longsword', damageDice: '1d8', damageType: 'slashing', versatileDice: '1d10',
				twoHanded: false, ranged: false, finesse: false, ability: null, proficient: true, magicBonus: 1
			}],
			spells: [{ slug: 'bless', name: 'Bless', level: 1, prepared: true }]
		});
		return file;
	};

	it('round-trips play state', () => {
		const file = played();
		expect(parseBackup(serializeBackup(file))).toEqual(file);
	});

	it.each([
		['currentHp', -1],
		['tempHp', 'x'],
		['hitDiceSpent', 21],
		['deathSaves', { successes: 4, failures: 0 }],
		['hpRolls', { 1: 6 }],
		['hpRolls', { 2: 0 }],
		['subclass', 3],
		['concentration', 3],
		['arcanaUsed', ['six']],
		['attacks', [{ id: 'a1', name: 'Longsword' }]],
		['spells', [{ slug: 'bless', name: 'Bless', level: 12, prepared: true }]]
	])('rejects a malformed %s', (field, value) => {
		const file = played();
		Object.assign(file.data.characters[0].draft, { [field]: value });
		expect(() => parseBackup(JSON.stringify(file))).toThrow(/Character 1 draft/);
	});
});

describe('backup validation', () => {
	it('rejects non-JSON, wrong formats and unsupported versions', () => {
		expect(() => parseBackup('not json')).toThrow(/not valid JSON/);
		expect(() => parseBackup(JSON.stringify({ format: 'campaign-forge-homebrew', version: 1 }))).toThrow(
			/not a Campaign Forge backup/
		);
		const file = fileWith(sampleData());
		expect(() => parseBackup(JSON.stringify({ ...file, version: 99 }))).toThrow(
			/Unsupported backup version 99/
		);
		expect(() => parseBackup(JSON.stringify({ ...file, exportedAt: 'yesterday' }))).toThrow(
			/invalid export timestamp/
		);
	});

	it('rejects missing sections and malformed records instead of applying part of a file', () => {
		const file = fileWith(sampleData());
		const missing = clone(file) as unknown as { data: Record<string, unknown> };
		delete missing.data.battleMaps;
		expect(() => parseBackup(JSON.stringify(missing))).toThrow(/battleMaps/);

		const badMap = clone(file);
		badMap.data.battleMaps[0].fog = ['9,9'];
		expect(() => parseBackup(JSON.stringify(badMap))).toThrow(/Battle map 1 is not a valid battle map/);

		const badMapHp = clone(file);
		badMapHp.data.battleMaps[0].tokens[0].hp = { current: 30, max: 12 };
		expect(() => parseBackup(JSON.stringify(badMapHp))).toThrow(/invalid current\/max/);

		const badCondition = clone(file);
		badCondition.data.battleMaps[0].tokens[0].conditions = ['Sleepy' as never];
		expect(() => parseBackup(JSON.stringify(badCondition))).toThrow(/unknown condition/);

		const badBackground = clone(file);
		badBackground.data.battleMaps[0].background = 'https://example.com/map.png';
		expect(() => parseBackup(JSON.stringify(badBackground))).toThrow(/invalid background image/);

		const badSize = clone(file);
		badSize.data.battleMaps[0].width = 99;
		expect(() => parseBackup(JSON.stringify(badSize))).toThrow(/invalid "width"/);

		const badDrawing = clone(file);
		badDrawing.data.battleMaps[0].drawings = [{ id: 'x', kind: 'text' } as never];
		expect(() => parseBackup(JSON.stringify(badDrawing))).toThrow(/drawing 1 is malformed/);

		const badScores = clone(file);
		badScores.data.characters[0].draft.scores.str = '16' as never;
		expect(() => parseBackup(JSON.stringify(badScores))).toThrow(/invalid "str"/);

		const badCharacter = clone(file);
		badCharacter.data.characters[0].draft = null as never;
		expect(() => parseBackup(JSON.stringify(badCharacter))).toThrow(/Character 1 draft/);

		const badCampaign = clone(file);
		badCampaign.data.campaigns[0].encounters[0].combatants[0].hp = { current: 4 } as never;
		expect(() => parseBackup(JSON.stringify(badCampaign))).toThrow(/missing a valid "max"/);

		const badHomebrew = clone(file);
		(badHomebrew.data.homebrew[0] as { kind: string }).kind = 'spell';
		expect(() => parseBackup(JSON.stringify(badHomebrew))).toThrow(/unknown homebrew kind/);

		const badRoll = clone(file);
		badRoll.data.diceHistory[0].rolls = [1, 'x'] as never;
		expect(() => parseBackup(JSON.stringify(badRoll))).toThrow(/non-numeric "rolls"/);

		const badSettings = clone(file);
		(badSettings.data.settings as unknown as Record<string, unknown>).inviteCode = 42;
		expect(() => parseBackup(JSON.stringify(badSettings))).toThrow(/inviteCode/);
	});
});

describe('backup merge', () => {
	it('adds missing records, keeps newer matching ids and never deletes', () => {
		const local = sampleData();
		const incoming = clone(sampleData());
		incoming.characters[0].updatedAt = T2;
		incoming.characters[0].draft.name = 'Brunkli the Bold';
		incoming.characters.push(character('hero-2', 'Sister Mabel'));
		incoming.campaigns[0].updatedAt = '2026-12-19T09:00:00.000Z';
		incoming.campaigns[0].name = 'Stale copy';
		incoming.homebrew[0].updatedAt = T2;
		incoming.homebrew[0].name = 'Very Lucky Coin';
		incoming.battleMaps[0].updatedAt = T2;
		incoming.battleMaps[0].name = 'The old mill (renamed)';
		incoming.battleMaps.push(map('map-2', 'River crossing'));
		incoming.diceHistory.push(roll('d8', '2026-12-20T12:00:00.000Z', 7));
		incoming.settings.inviteCode = 'other-group';

		const merged = mergeBackupData(local, incoming);
		expect(merged.stats.characters).toEqual({ added: 1, updated: 1, kept: 0 });
		expect(merged.stats.campaigns).toEqual({ added: 0, updated: 0, kept: 1 });
		expect(merged.stats.homebrew).toEqual({ added: 0, updated: 1, kept: 0 });
		expect(merged.stats.battleMaps).toEqual({ added: 1, updated: 1, kept: 0 });
		expect(merged.stats.diceHistory).toEqual({ added: 1, updated: 0, kept: 2 });

		const data = merged.data;
		expect(data.characters.map((c) => c.id).sort()).toEqual(['hero', 'hero-2']);
		expect(data.characters.find((c) => c.id === 'hero')?.draft.name).toBe('Brunkli the Bold');
		expect(data.campaigns[0].name).toBe('Depths of the Plaguelands');
		expect(data.homebrew[0].name).toBe('Very Lucky Coin');
		expect(data.battleMaps.map((m) => m.name).sort()).toEqual([
			'River crossing',
			'The old mill (renamed)'
		]);
		expect(data.diceHistory).toHaveLength(3);
		expect(data.diceHistory[0].at).toBe('2026-12-20T12:00:00.000Z');
		expect(data.settings.inviteCode).toBe('group-secret');
	});

	it('uses the backup invite code only when the local one is empty', () => {
		const local = sampleData();
		local.settings.inviteCode = '';
		const incoming = sampleData();
		expect(mergeBackupData(local, incoming).data.settings.inviteCode).toBe('group-secret');
	});

	it('unions dice history by roll fingerprint and caps it at 100', () => {
		const local = sampleData();
		const incoming = sampleData();
		for (let i = 0; i < 120; i++) {
			const at = new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString();
			incoming.diceHistory.push(roll('d20', at, (i % 20) + 1));
		}
		const merged = mergeBackupData(local, incoming);
		expect(merged.data.diceHistory).toHaveLength(100);
		expect(merged.stats.diceHistory.kept).toBe(2);
		expect(merged.stats.diceHistory.added).toBe(120);
	});
});
