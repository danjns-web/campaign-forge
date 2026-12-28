import { corsHeaders, rejectDisallowedOrigin } from './cors.ts';
import { Room } from './room.ts';

export { Room };

function roomNamespace(env: Env, ctx: ExecutionContext): DurableObjectNamespace {
	return env.ROOM ?? ctx.exports.Room;
}

function randomId(bytes = 9): string {
	const buffer = new Uint8Array(bytes);
	crypto.getRandomValues(buffer);
	return Array.from(buffer, (value) => value.toString(16).padStart(2, '0')).join('');
}

function json(data: unknown, origin: string | null, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			...corsHeaders(origin)
		}
	});
}

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const origin = request.headers.get('Origin');
		const denied = rejectDisallowedOrigin(request);
		if (denied) return denied;

		if (request.method === 'OPTIONS') {
			return new Response(null, { status: 204, headers: corsHeaders(origin) });
		}

		const url = new URL(request.url);

		if (request.method === 'GET' && url.pathname === '/health') {
			return json({ ok: true, service: 'campaign-forge-rooms' }, origin);
		}

		if (request.method === 'POST' && url.pathname === '/rooms') {
			const roomId = randomId(6);
			const dmKey = randomId(16);
			const stub = roomNamespace(env, ctx).getByName(roomId) as DurableObjectStub & {
				create(dmKey: string): Promise<void>;
			};
			await stub.create(dmKey);
			return json({ roomId, dmKey }, origin, 201);
		}

		const socketMatch = url.pathname.match(/^\/rooms\/([a-zA-Z0-9_-]+)\/ws$/);
		if (socketMatch && request.headers.get('Upgrade') === 'websocket') {
			const stub = roomNamespace(env, ctx).getByName(socketMatch[1]);
			return stub.fetch(request);
		}

		return json({ error: 'Not found' }, origin, 404);
	}
};
