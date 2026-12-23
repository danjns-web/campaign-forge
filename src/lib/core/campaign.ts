// Campaign data shapes. Kept in core so backups can validate them without
// importing the localStorage-backed store.

import type { Encounter } from '#lib/core/combat.ts';

export interface JournalNote {
	id: string;
	title: string;
	body: string;
	updatedAt: string;
}

export interface Campaign {
	id: string;
	name: string;
	createdAt: string;
	updatedAt: string;
	/** ids of characters on this campaign's party */
	characterIds: string[];
	notes: JournalNote[];
	encounters: Encounter[];
}
