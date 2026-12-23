import type { RequestEvent } from '@sveltejs/kit';
import { guard, getDb } from '#lib/server/auth.ts';
import type { Character } from '#lib/core/character.ts';

interface CharacterRow {
	id: string;
	payload: string;
	updated_at: string;
}

export async function GET(event: RequestEvent) {
	const denied = guard(event);
	if (denied) return denied;
	const db = getDb();
	if (db instanceof Response) return db;

	const { results } = await db
		.prepare('SELECT id, payload, updated_at FROM characters ORDER BY updated_at DESC LIMIT 500')
		.all<CharacterRow>();
	const characters = (results ?? []).map((row) => JSON.parse(row.payload) as Character);
	return Response.json({ characters });
}

export async function POST(event: RequestEvent) {
	const denied = guard(event);
	if (denied) return denied;
	const db = getDb();
	if (db instanceof Response) return db;

	let body: { character?: Character };
	try {
		body = await event.request.json();
	} catch {
		return Response.json({ error: 'invalid JSON body' }, { status: 400 });
	}
	const character = body?.character;
	if (
		!character ||
		typeof character.id !== 'string' ||
		!character.id ||
		typeof character.updatedAt !== 'string' ||
		!character.draft
	) {
		return Response.json({ error: 'character must have id, updatedAt and draft' }, { status: 400 });
	}

	await db
		.prepare('INSERT OR REPLACE INTO characters (id, payload, updated_at) VALUES (?1, ?2, ?3)')
		.bind(character.id, JSON.stringify(character), character.updatedAt)
		.run();
	return Response.json({ ok: true });
}
