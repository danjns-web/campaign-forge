// Settings: the group invite code, stored locally. It is sent as
// X-Invite-Code on optional sync calls; sync is dormant on static hosting.

import { browser } from '$app/env';

const KEY = 'campaign-forge:invite-code';

let inviteCode = $state('');
let loaded = $state(false);

export function initSettings(): void {
	if (!browser || loaded) return;
	try {
		inviteCode = localStorage.getItem(KEY) ?? '';
	} catch {
		inviteCode = '';
	}
	loaded = true;
}

export function getInviteCode(): string {
	return inviteCode;
}

function persist(): boolean {
	if (!browser) return true;
	try {
		if (inviteCode) localStorage.setItem(KEY, inviteCode);
		else localStorage.removeItem(KEY);
		return true;
	} catch {
		return false;
	}
}

/** Replace the local invite code from a backup. Rolls back on storage failure. */
export function replaceInviteCode(code: string): void {
	const previous = inviteCode;
	inviteCode = code.trim();
	if (!persist()) {
		inviteCode = previous;
		throw new Error('Could not save settings: browser storage is full or blocked.');
	}
}
