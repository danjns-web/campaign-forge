// Dice roll history, localStorage-backed with runes.

import { browser } from '$app/env';
import type { RollResult } from '#lib/core/dice.ts';
import { persistJson, storageSaveMessage } from '#lib/stores/storage.svelte.ts';

const KEY = 'campaign-forge:dice-history';
const MAX_ENTRIES = 100;

let history = $state<RollResult[]>([]);
let loaded = $state(false);

function read(): RollResult[] {
	if (!browser) return [];
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as RollResult[]) : [];
	} catch {
		return [];
	}
}

function persist(): boolean {
	if (!browser) return true;
	return persistJson(KEY, history, 'dice history');
}

export function initHistory(): void {
	if (!browser || loaded) return;
	history = read();
	loaded = true;
}

export function listHistory(): RollResult[] {
	return history;
}

export function addHistory(entry: RollResult): void {
	const previous = history;
	history = [entry, ...history].slice(0, MAX_ENTRIES);
	if (!persist()) {
		history = previous;
		throw new Error(storageSaveMessage('dice history'));
	}
}

export function clearHistory(): void {
	const previous = history;
	history = [];
	if (!persist()) {
		history = previous;
		throw new Error(storageSaveMessage('dice history'));
	}
}

/** Replace dice history from a validated backup. Rolls back on storage failure. */
export function replaceHistory(incoming: RollResult[]): void {
	const previous = history;
	history = [...incoming].slice(0, MAX_ENTRIES);
	if (!persist()) {
		history = previous;
		throw new Error(storageSaveMessage('dice history'));
	}
}
