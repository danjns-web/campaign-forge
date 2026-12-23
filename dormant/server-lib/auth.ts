// Invite gate for the sync API. Fails closed: if INVITE_CODE is not
// configured as a Worker secret, sync endpoints return 503 and nothing
// is stored. Env comes from the cloudflare:workers module (see app.d.ts).

import type { RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';

/** Combined gate: server configured + valid invite code. null means allowed. */
export function guard(event: RequestEvent): Response | null {
	const secret = env.INVITE_CODE;
	if (!secret) {
		return Response.json({ error: 'sync not configured on this server' }, { status: 503 });
	}
	const code = event.request.headers.get('x-invite-code') ?? '';
	if (!code || code !== secret) {
		return Response.json({ error: 'invalid invite code' }, { status: 401 });
	}
	return null;
}

export function getDb(): App.D1Database | Response {
	const db = env.DB;
	if (!db) {
		return Response.json({ error: 'database not bound' }, { status: 503 });
	}
	return db;
}

export function syncConfigured(): boolean {
	return Boolean(env.INVITE_CODE);
}
