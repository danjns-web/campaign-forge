import type { CallParticipant, JoinResult, SessionDescription } from './types.ts';

export class CallApiError extends Error {
	constructor(
		message: string,
		public readonly status: number
	) {
		super(message);
		this.name = 'CallApiError';
	}
}

async function readError(response: Response): Promise<string> {
	try {
		const body = (await response.json()) as { error?: string };
		if (body.error) return body.error;
	} catch {
		// Fall through to the status text.
	}
	return `Call request failed (${response.status}).`;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
	const response = await fetch(path, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!response.ok) throw new CallApiError(await readError(response), response.status);
	return (await response.json()) as T;
}

export async function joinRoom(roomName: string, displayName: string): Promise<JoinResult> {
	return postJson<JoinResult>('/calls/join', { roomName, displayName });
}

export async function publishTracks(
	memberId: string,
	memberToken: string,
	sessionDescription: SessionDescription,
	tracks: { mid: string; trackName: string; kind: 'audio' | 'video' }[]
) {
	return postJson<{
		sessionId: string;
		sessionDescription?: SessionDescription;
		requiresImmediateRenegotiation: boolean;
		tracks: { mid?: string; trackName?: string; errorCode?: string }[];
	}>('/calls/publish', { memberId, memberToken, sessionDescription, tracks });
}

export async function subscribeTracks(memberId: string, memberToken: string) {
	return postJson<{
		sessionId: string | null;
		sessionDescription?: SessionDescription;
		requiresImmediateRenegotiation: boolean;
		tracks: {
			mid: string;
			sessionId: string;
			trackName: string;
			kind: 'audio' | 'video';
			memberId?: string;
		}[];
		participants: CallParticipant[];
	}>('/calls/subscribe', { memberId, memberToken });
}

export async function renegotiate(
	memberId: string,
	memberToken: string,
	role: 'publish' | 'subscribe',
	sessionDescription: SessionDescription
) {
	return postJson<{ ok: boolean }>('/calls/renegotiate', {
		memberId,
		memberToken,
		role,
		sessionDescription
	});
}

export async function heartbeat(memberId: string, memberToken: string) {
	return postJson<{ ok: boolean; participants: CallParticipant[] }>('/calls/heartbeat', {
		memberId,
		memberToken
	});
}

export async function continueCall(memberId: string, memberToken: string) {
	return postJson<{ ok: boolean; callWindowStart: number }>('/calls/continue', {
		memberId,
		memberToken
	});
}

export async function leaveRoom(memberId: string, memberToken: string) {
	return postJson<{ ok: boolean }>('/calls/leave', { memberId, memberToken });
}

export async function fetchRoom(memberId: string, memberToken: string) {
	return postJson<{ participants: CallParticipant[] }>('/calls/room', { memberId, memberToken });
}
