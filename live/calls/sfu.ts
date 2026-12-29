/**
 * Cloudflare Realtime SFU HTTPS client.
 *
 * Request bodies use only fields shown in:
 * - https://developers.cloudflare.com/realtime/sfu/get-started/
 * - https://developers.cloudflare.com/realtime/sfu/api/
 * - the OpenAPI schema linked from that API page
 * - https://developers.cloudflare.com/realtime/sfu/get-started/connection-patterns/
 *
 * POST /sessions/new is sent with no request body.
 */

import type {
	FetchLike,
	SessionDescription,
	SfuSessionResponse,
	SfuTracksResponse
} from './types.ts';

export const SFU_BASE = 'https://rtc.live.cloudflare.com/v1';

export class SfuError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
	}
}

export class SfuClient {
	constructor(
		private appId: string,
		private appSecret: string,
		// Cloudflare Workers requires fetch to be called with globalThis as its receiver.
		private fetchFn: FetchLike = (input, init) => globalThis.fetch(input, init)
	) {}

	async createSession(): Promise<string> {
		const response = await this.fetchFn(`${SFU_BASE}/apps/${this.appId}/sessions/new`, {
			method: 'POST',
			headers: this.headers()
		});
		const body = (await readJson(response)) as SfuSessionResponse;
		if (!response.ok || !body.sessionId) {
			throw new SfuError(publicSfuError(body, 'Could not create a media session.'), response.status);
		}
		return body.sessionId;
	}

	async publishTracks(
		sessionId: string,
		sessionDescription: SessionDescription,
		tracks: { mid: string; trackName: string }[]
	): Promise<SfuTracksResponse> {
		return this.tracksNew(sessionId, {
			sessionDescription: { type: sessionDescription.type, sdp: sessionDescription.sdp },
			tracks: tracks.map((track) => ({
				location: 'local',
				mid: track.mid,
				trackName: track.trackName
			}))
		});
	}

	async subscribeTracks(
		sessionId: string,
		tracks: { sessionId: string; trackName: string }[]
	): Promise<SfuTracksResponse> {
		return this.tracksNew(sessionId, {
			tracks: tracks.map((track) => ({
				location: 'remote',
				sessionId: track.sessionId,
				trackName: track.trackName
			}))
		});
	}

	async renegotiate(sessionId: string, sessionDescription: SessionDescription): Promise<void> {
		const response = await this.fetchFn(
			`${SFU_BASE}/apps/${this.appId}/sessions/${sessionId}/renegotiate`,
			{
				method: 'PUT',
				headers: this.headers(),
				body: JSON.stringify({
					sessionDescription: { type: sessionDescription.type, sdp: sessionDescription.sdp }
				})
			}
		);
		const body = (await readJson(response)) as { errorCode?: string; errorDescription?: string };
		if (!response.ok || body.errorCode) {
			throw new SfuError(publicSfuError(body, 'Could not finish media negotiation.'), response.status);
		}
	}

	async closeTracks(sessionId: string, mids: string[]): Promise<void> {
		if (mids.length === 0) return;
		const response = await this.fetchFn(
			`${SFU_BASE}/apps/${this.appId}/sessions/${sessionId}/tracks/close`,
			{
				method: 'PUT',
				headers: this.headers(),
				body: JSON.stringify({
					tracks: mids.map((mid) => ({ mid })),
					force: true
				})
			}
		);
		if (response.status === 404 || response.status === 410) return;
		const body = (await readJson(response)) as SfuTracksResponse;
		if (!response.ok && !body.tracks) {
			throw new SfuError(publicSfuError(body, 'Could not close media tracks.'), response.status);
		}
	}

	private async tracksNew(sessionId: string, payload: unknown): Promise<SfuTracksResponse> {
		const response = await this.fetchFn(
			`${SFU_BASE}/apps/${this.appId}/sessions/${sessionId}/tracks/new`,
			{
				method: 'POST',
				headers: this.headers(),
				body: JSON.stringify(payload)
			}
		);
		const body = (await readJson(response)) as SfuTracksResponse;
		if (!response.ok || body.errorCode) {
			throw new SfuError(publicSfuError(body, 'Could not set up media tracks.'), response.status);
		}
		return body;
	}

	private headers(): HeadersInit {
		return {
			Authorization: `Bearer ${this.appSecret}`,
			'Content-Type': 'application/json'
		};
	}
}

async function readJson(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return {};
	}
}

function publicSfuError(
	body: { errorDescription?: string; errorCode?: string },
	fallback: string
): string {
	if (body.errorDescription) return body.errorDescription;
	if (body.errorCode) return body.errorCode;
	return fallback;
}
