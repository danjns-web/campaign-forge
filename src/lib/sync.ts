// Minimal client for the Workers/D1 API. All sync calls send the invite code
// header; the Worker fails closed when INVITE_CODE is not configured.

import type { Character } from '#lib/core/character.ts';
import type { RollResult } from '#lib/core/dice.ts';
import { getInviteCode } from '#lib/stores/settings.svelte.ts';

export interface SyncResult {
	ok: boolean;
	status?: number;
	error?: string;
}

async function call(
	path: string,
	init: RequestInit = {}
): Promise<{ status: number; body: unknown }> {
	const headers = new Headers(init.headers);
	headers.set('content-type', 'application/json');
	const code = getInviteCode();
	if (code) headers.set('x-invite-code', code);
	const res = await fetch(`/api${path}`, { ...init, headers });
	const contentType = res.headers.get('content-type') ?? '';
	if (!contentType.includes('application/json')) {
		// A static host (or proxy) answered with HTML: no sync server here.
		return { status: 503, body: { error: 'no sync server on this deployment' } };
	}
	let body: unknown = null;
	try {
		body = await res.json();
	} catch {
		// non-JSON response
	}
	return { status: res.status, body };
}

export async function healthCheck(): Promise<{ ok: boolean; syncConfigured: boolean }> {
	try {
		const { body } = await call('/health');
		const b = body as { ok?: boolean; syncConfigured?: boolean };
		return { ok: b?.ok === true, syncConfigured: b?.syncConfigured === true };
	} catch {
		return { ok: false, syncConfigured: false };
	}
}

export async function pushCharacter(character: Character): Promise<SyncResult> {
	try {
		const { status, body } = await call('/characters', {
			method: 'POST',
			body: JSON.stringify({ character })
		});
		if (status >= 200 && status < 300) return { ok: true };
		const err = (body as { error?: string } | null)?.error ?? `HTTP ${status}`;
		return { ok: false, status, error: err };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : 'network error' };
	}
}

export async function pullCharacters(): Promise<{ ok: boolean; characters?: Character[]; error?: string }> {
	try {
		const { status, body } = await call('/characters');
		if (status >= 200 && status < 300) {
			const b = body as { characters?: Character[] };
			return { ok: true, characters: b.characters ?? [] };
		}
		const err = (body as { error?: string } | null)?.error ?? `HTTP ${status}`;
		return { ok: false, error: err };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : 'network error' };
	}
}

export async function pushHistoryEntry(entry: RollResult): Promise<SyncResult> {
	try {
		const { status, body } = await call('/history', {
			method: 'POST',
			body: JSON.stringify({ entry })
		});
		if (status >= 200 && status < 300) return { ok: true };
		const err = (body as { error?: string } | null)?.error ?? `HTTP ${status}`;
		return { ok: false, status, error: err };
	} catch {
		return { ok: false, error: 'network error' };
	}
}
