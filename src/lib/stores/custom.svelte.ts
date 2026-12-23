// Homebrew content storage: localStorage-backed with runes, per-device
// until the sync backend returns. Same pattern as the characters store.

import { browser } from '$app/env';
import {
	mergeCustom,
	type CustomEntry,
	type CustomKind
} from '#lib/core/custom.ts';
import { persistJson, storageSaveMessage } from '#lib/stores/storage.svelte.ts';

const KEY = 'campaign-forge:custom';

let entries = $state<CustomEntry[]>([]);
let loaded = $state(false);

function read(): CustomEntry[] {
	if (!browser) return [];
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as CustomEntry[]) : [];
	} catch {
		return [];
	}
}

function persist(): boolean {
	if (!browser) return true;
	return persistJson(KEY, entries, 'homebrew');
}

export function initCustom(): void {
	if (!browser || loaded) return;
	entries = read().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	loaded = true;
}

export function listCustom(kind?: CustomKind): CustomEntry[] {
	return kind ? entries.filter((e) => e.kind === kind) : entries;
}

export function getCustom(id: string): CustomEntry | undefined {
	return entries.find((e) => e.id === id);
}

export function saveCustom(entry: CustomEntry): CustomEntry {
	const stamped = { ...entry, updatedAt: new Date().toISOString() };
	const existing = entries.find((e) => e.id === entry.id);
	const previous = entries;
	if (existing) {
		entries = entries.map((e) => (e.id === entry.id ? stamped : e));
	} else {
		entries = [stamped, ...entries];
	}
	entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		entries = previous;
		throw new Error(storageSaveMessage('homebrew'));
	}
	return stamped;
}

export function removeCustom(id: string): void {
	const previous = entries;
	entries = entries.filter((e) => e.id !== id);
	if (!persist()) {
		entries = previous;
		throw new Error(storageSaveMessage('homebrew'));
	}
}

/** Import from an export file; newer wins per id. Returns [added, updated]. */
export function importCustom(incoming: CustomEntry[]): { added: number; updated: number } {
	let added = 0;
	let updated = 0;
	for (const inc of incoming) {
		const cur = entries.find((e) => e.id === inc.id);
		if (!cur) added++;
		else if (inc.updatedAt > cur.updatedAt) updated++;
	}
	const previous = entries;
	entries = mergeCustom(entries, incoming);
	if (!persist()) {
		entries = previous;
		throw new Error(storageSaveMessage('homebrew'));
	}
	return { added, updated };
}

export function exportAll(): CustomEntry[] {
	return entries;
}

/** Replace all homebrew from a validated backup. Rolls back on storage failure. */
export function replaceCustom(incoming: CustomEntry[]): void {
	const previous = entries;
	entries = [...incoming].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		entries = previous;
		throw new Error(storageSaveMessage('homebrew'));
	}
}