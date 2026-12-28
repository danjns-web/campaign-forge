import { isAllowedRoomOrigin } from '../../../src/lib/rooms/origin.ts';

export function corsHeaders(origin: string | null): HeadersInit {
	if (!isAllowedRoomOrigin(origin) || !origin) return {};
	return {
		'Access-Control-Allow-Origin': origin,
		'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
		'Access-Control-Allow-Headers': 'content-type',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	};
}

export function rejectDisallowedOrigin(request: Request): Response | null {
	const origin = request.headers.get('Origin');
	if (!origin) return null;
	if (isAllowedRoomOrigin(origin)) return null;
	return new Response('Origin not allowed', { status: 403 });
}
