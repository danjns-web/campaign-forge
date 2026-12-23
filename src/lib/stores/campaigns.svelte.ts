// Campaign storage: localStorage-backed with runes. A campaign groups the
// party (character ids), a journal, and combat encounters. Per-device like
// everything else until the sync backend returns.

import { browser } from '$app/env';
import type { Campaign, JournalNote } from '#lib/core/campaign.ts';
import { persistJson, storageSaveMessage } from '#lib/stores/storage.svelte.ts';

export type { Campaign, JournalNote } from '#lib/core/campaign.ts';

const KEY = 'campaign-forge:campaigns';

let campaigns = $state<Campaign[]>([]);
let loaded = $state(false);

function read(): Campaign[] {
	if (!browser) return [];
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as Campaign[]) : [];
	} catch {
		return [];
	}
}

function persist(): boolean {
	if (!browser) return true;
	return persistJson(KEY, campaigns, 'campaigns');
}

export function initCampaigns(): void {
	if (!browser || loaded) return;
	campaigns = read().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	loaded = true;
}

export function listCampaigns(): Campaign[] {
	return campaigns;
}

export function getCampaign(id: string): Campaign | undefined {
	return campaigns.find((c) => c.id === id);
}

export function createCampaign(name: string): Campaign {
	const now = new Date().toISOString();
	const campaign: Campaign = {
		id: crypto.randomUUID(),
		name: name.trim() || 'New campaign',
		createdAt: now,
		updatedAt: now,
		characterIds: [],
		notes: [],
		encounters: []
	};
	const previous = campaigns;
	campaigns = [campaign, ...campaigns];
	if (!persist()) {
		campaigns = previous;
		throw new Error(storageSaveMessage('campaigns'));
	}
	return campaign;
}

/** Update a campaign through a function; stamps updatedAt and re-sorts. */
export function updateCampaign(id: string, fn: (c: Campaign) => Campaign): Campaign | undefined {
	const existing = getCampaign(id);
	if (!existing) return undefined;
	const next = { ...fn(existing), updatedAt: new Date().toISOString() };
	const previous = campaigns;
	campaigns = campaigns.map((c) => (c.id === id ? next : c));
	campaigns.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		campaigns = previous;
		throw new Error(storageSaveMessage('campaigns'));
	}
	return next;
}

export function removeCampaign(id: string): void {
	const previous = campaigns;
	campaigns = campaigns.filter((c) => c.id !== id);
	if (!persist()) {
		campaigns = previous;
		throw new Error(storageSaveMessage('campaigns'));
	}
}

/** Replace all campaigns from a validated backup. Rolls back on storage failure. */
export function replaceCampaigns(incoming: Campaign[]): void {
	const previous = campaigns;
	campaigns = [...incoming].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (!persist()) {
		campaigns = previous;
		throw new Error(storageSaveMessage('campaigns'));
	}
}

export function newNoteId(): string {
	return crypto.randomUUID();
}