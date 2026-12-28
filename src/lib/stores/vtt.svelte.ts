// Battle-map storage: localStorage-backed with runes, per-device like the
// rest of Campaign Forge. Maps contain grid positions, token metadata and an
// optional user-supplied background image stored on this device.

import { browser } from '$app/env';
import {
	createBattleMap,
	normalizeBattleMap,
	type BattleMap
} from '#lib/core/vtt.ts';

const KEY = 'campaign-forge:vtt-maps';

let maps = $state<BattleMap[]>([]);
let loaded = $state(false);
let storageError = $state<string | null>(null);

function read(): BattleMap[] {
	if (!browser) return [];
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.map((value) => normalizeBattleMap(value))
			.filter((map): map is BattleMap => map !== null);
	} catch {
		return [];
	}
}

function persist(): boolean {
	if (!browser) return true;
	try {
		localStorage.setItem(KEY, JSON.stringify(maps));
		storageError = null;
		return true;
	} catch {
		storageError =
			'Browser storage is full or blocked. This change is only in memory and will be lost on reload.';
		return false;
	}
}

export function initVtt(): void {
	if (!browser || loaded) return;
	maps = read();
	loaded = true;
}

export function listMaps(): BattleMap[] {
	return maps;
}

export function getMap(id: string): BattleMap | undefined {
	return maps.find((map) => map.id === id);
}

/** Last background/save failure, for a clear message on the table. */
export function getVttStorageError(): string | null {
	return storageError;
}

export function clearVttStorageError(): void {
	storageError = null;
}

export function createMap(
	name: string,
	campaignId: string | null = null,
	width?: number,
	height?: number
): BattleMap {
	const map = createBattleMap(name, campaignId, width, height);
	maps = [map, ...maps];
	persist();
	return map;
}

/** Update a map through a JSON-safe copy; stamps updatedAt. No-ops are ignored. */
export function updateMap(id: string, fn: (map: BattleMap) => BattleMap): BattleMap | undefined {
	const existing = getMap(id);
	if (!existing) return undefined;
	const result = fn(existing);
	if (result === existing) return existing;
	const next = { ...result, updatedAt: new Date().toISOString() };
	maps = maps.map((map) => (map.id === id ? next : map));
	persist();
	return next;
}

export function removeMap(id: string): void {
	maps = maps.filter((map) => map.id !== id);
	persist();
}

/** Replace all maps from a validated backup. Rolls back on storage failure. */
export function replaceMaps(incoming: BattleMap[]): void {
	const previous = maps;
	maps = [...incoming];
	if (!persist()) {
		maps = previous;
		throw new Error(
			'Could not save battle maps: browser storage is full or blocked. Nothing was changed.'
		);
	}
}
