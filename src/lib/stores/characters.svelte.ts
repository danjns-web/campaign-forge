// Character storage: localStorage-backed with runes. Local-first means data
// stays in this browser; it does not imply offline caching on static hosting.

import { browser } from '$app/env';
import {
	newCharacterId,
	normalizeDraft,
	type Character,
	type CharacterDraft
} from '#lib/core/character.ts';
import { persistJson, storageSaveMessage } from '#lib/stores/storage.svelte.ts';

const KEY = 'campaign-forge:characters';

let characters = $state<Character[]>([]);
let loaded = $state(false);

function read(): Character[] {
	if (!browser) return [];
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		// drafts saved by older builds lack later fields; fill them in
		return parsed.map((c: Character) => ({ ...c, draft: normalizeDraft(c.draft) }));
	} catch {
		return [];
	}
}

function persist(): boolean {
	if (!browser) return true;
	return persistJson(KEY, characters, 'characters');
}

export function initCharacters(): void {
	if (!browser || loaded) return;
	characters = read().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	loaded = true;
}

export function listCharacters(): Character[] {
	return characters;
}

export function getCharacter(id: string): Character | undefined {
	return characters.find((c) => c.id === id);
}

export function saveCharacter(draft: CharacterDraft, id?: string): Character {
	const now = new Date().toISOString();
	const existing = id ? getCharacter(id) : undefined;
	const character: Character = existing
		? { ...existing, draft, updatedAt: now }
		: {
				id: id ?? newCharacterId(),
				createdAt: now,
				updatedAt: now,
				draft
			};
	const previous = characters;
	if (existing) {
		characters = characters.map((c) => (c.id === character.id ? character : c));
	} else {
		characters = [character, ...characters];
	}
	characters.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		characters = previous;
		throw new Error(storageSaveMessage('characters'));
	}
	return character;
}

export function removeCharacter(id: string): void {
	const previous = characters;
	characters = characters.filter((c) => c.id !== id);
	if (!persist()) {
		characters = previous;
		throw new Error(storageSaveMessage('characters'));
	}
}

/** Replace the local list with a merged set (used after pulling from the API). */
export function mergeCharacters(incoming: Character[]): void {
	const byId = new Map(characters.map((c) => [c.id, c]));
	for (const inc of incoming) {
		const local = byId.get(inc.id);
		if (!local || inc.updatedAt > local.updatedAt) {
			byId.set(inc.id, inc);
		}
	}
	const previous = characters;
	characters = [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		characters = previous;
		throw new Error(storageSaveMessage('characters'));
	}
}

/** Replace all characters from a validated backup. Rolls back on storage failure. */
export function replaceCharacters(incoming: Character[]): void {
	const previous = characters;
	characters = [...incoming].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		characters = previous;
		throw new Error(storageSaveMessage('characters'));
	}
}
