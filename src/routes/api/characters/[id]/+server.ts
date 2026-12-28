import type { RequestEvent } from '@sveltejs/kit';
import { guard, getDb } from '#lib/server/auth.ts';

export async function DELETE(event: RequestEvent) {
	const denied = guard(event);
	if (denied) return denied;
	const db = getDb();
	if (db instanceof Response) return db;

	const id = event.params.id;
	await db.prepare('DELETE FROM characters WHERE id = ?1').bind(id).run();
	return Response.json({ ok: true });
}
