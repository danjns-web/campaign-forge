// Orchestrates full local backups across every store. UI code calls these
// functions; format/validation/merge rules live in core/backup.ts.

import { APP_VERSION } from '#lib/version.ts';
import {
	backupCounts,
	buildBackup,
	mergeBackupData,
	parseBackup,
	type BackupCounts,
	type BackupData,
	type BackupFile,
	type MergeStats
} from '#lib/core/backup.ts';
import {
	listCharacters,
	replaceCharacters
} from '#lib/stores/characters.svelte.ts';
import {
	listCampaigns,
	replaceCampaigns
} from '#lib/stores/campaigns.svelte.ts';
import { listCustom, replaceCustom } from '#lib/stores/custom.svelte.ts';
import { listHistory, replaceHistory } from '#lib/stores/history.svelte.ts';
import { getInviteCode, replaceInviteCode } from '#lib/stores/settings.svelte.ts';
import { listMaps, replaceMaps } from '#lib/stores/vtt.svelte.ts';

function plain<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

/** Snapshot every local store as JSON-safe data. */
export function collectBackupData(): BackupData {
	return {
		characters: plain(listCharacters()),
		campaigns: plain(listCampaigns()),
		homebrew: plain(listCustom()),
		diceHistory: plain(listHistory()),
		settings: { inviteCode: getInviteCode() },
		battleMaps: plain(listMaps())
	};
}

export function createBackupFile(): BackupFile {
	return buildBackup(collectBackupData(), APP_VERSION);
}

export function currentBackupCounts(): BackupCounts {
	return backupCounts(collectBackupData());
}

export type RestoreMode = 'merge' | 'replace';

export interface ApplyBackupResult {
	mode: RestoreMode;
	counts: BackupCounts;
	stats: MergeStats | null;
}

function writeAll(data: BackupData): void {
	replaceCharacters(data.characters);
	replaceCampaigns(data.campaigns);
	replaceCustom(data.homebrew);
	replaceHistory(data.diceHistory);
	replaceMaps(data.battleMaps);
	replaceInviteCode(data.settings.inviteCode);
}

/**
 * Validate then apply a backup. Every record was checked during parse; if a
 * storage write fails, the in-memory snapshot is written back where possible
 * and the caller gets a clear error. Callers should download a safety copy
 * before using replace mode.
 */
export function applyBackupFile(file: BackupFile, mode: RestoreMode): ApplyBackupResult {
	const validated = parseBackup(JSON.stringify(file));
	const current = collectBackupData();
	const merged =
		mode === 'merge' ? mergeBackupData(current, validated.data) : null;
	const next = merged?.data ?? validated.data;

	try {
		writeAll(next);
	} catch (error) {
		try {
			writeAll(current);
		} catch {
			// Storage is still failing; the downloaded safety copy remains the fallback.
		}
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(
			`Restore could not finish: ${detail} Your previous data was restored where possible; keep the safety copy and reload.`
		);
	}

	return {
		mode,
		counts: backupCounts(next),
		stats: merged?.stats ?? null
	};
}
