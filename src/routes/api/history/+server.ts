import type { RequestEvent } from '@sveltejs/kit';
import { guard, getDb } from '#lib/server/auth.ts';
import type { RollResult } from '#lib/core/dice.ts';

interface HistoryRow {
	id: number;
	payload: string;
	created_at: string;
}

export async function GET(event: RequestEvent) {
	const denied = guard(event);
	if (denied) return denied;
	const db = getDb();
	if (db instanceof Response) return db;

	const { results } = await db
		.prepare('SELECT id, payload, created_at FROM dice_history ORDER BY id DESC LIMIT 100')
		.all<HistoryRow>();
	const entries = (results ?? []).map((row) => JSON.parse(row.payload) as RollResult);
	return Response.json({ entries });
}

export async function POST(event: RequestEvent) {
	const denied = guard(event);
	if (denied) return denied;
	const db = getDb();
	if (db instanceof Response) return db;

	let body: { entry?: RollResult };
	try {
		body = await event.request.json();
	} catch {
		return Response.json({ error: 'invalid JSON body' }, { status: 400 });
	}
	const entry = body?.entry;
	if (!entry || typeof entry.notation !== 'string' || typeof entry.total !== 'number') {
		return Response.json({ error: 'entry must have notation and total' }, { status: 400 });
	}

	await db
		.prepare('INSERT INTO dice_history (payload, created_at) VALUES (?1, ?2)')
		.bind(JSON.stringify(entry), entry.at ?? new Date().toISOString())
		.run();
	return Response.json({ ok: true });
}
