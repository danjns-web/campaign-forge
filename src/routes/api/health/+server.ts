import type { RequestEvent } from '@sveltejs/kit';
import { syncConfigured } from '#lib/server/auth.ts';

export function GET(_event: RequestEvent) {
	return Response.json({ ok: true, syncConfigured: syncConfigured() });
}
