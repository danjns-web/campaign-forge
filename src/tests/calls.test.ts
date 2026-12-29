import { describe, expect, it, vi } from 'vitest';
import {
	decideStartCall,
	DEFAULT_MONTHLY_GB_BUDGET,
	DEFAULT_MONTHLY_MINUTE_BUDGET,
	requestTriesToSendSecret
} from '../../live/calls/budget.ts';
import { handleCallsRequest } from '../../live/calls/handler.ts';
import { MemoryCallStore } from '../../live/calls/store.ts';

const SECRET = 'test-realtime-secret-value';

function jsonRequest(path: string, body: unknown): Request {
	return new Request(`https://campaign-forge.test${path}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
}

describe('call budget guard', () => {
	it('defaults well under the 1,000 GB free allowance', () => {
		expect(DEFAULT_MONTHLY_GB_BUDGET).toBeLessThan(1000);
		expect(DEFAULT_MONTHLY_MINUTE_BUDGET).toBeGreaterThan(0);
	});

	it('refuses a new call when the monthly minute budget is already used', () => {
		const decision = decideStartCall(
			{ month: '2026-12', minutes: 2000, estimatedGb: 1 },
			{ monthlyMinutes: 2000, monthlyGb: 40 }
		);
		expect(decision.allowed).toBe(false);
		expect(decision.reason).toMatch(/minute budget/i);
	});

	it('refuses a new call when the monthly gigabyte budget is already used', () => {
		const decision = decideStartCall(
			{ month: '2026-12', minutes: 10, estimatedGb: 40 },
			{ monthlyMinutes: 2000, monthlyGb: 40 }
		);
		expect(decision.allowed).toBe(false);
		expect(decision.reason).toMatch(/data budget/i);
	});

	it('allows a new call while both budgets still have room', () => {
		const decision = decideStartCall(
			{ month: '2026-12', minutes: 12, estimatedGb: 0.2 },
			{ monthlyMinutes: 2000, monthlyGb: 40 }
		);
		expect(decision.allowed).toBe(true);
	});

	it('refuses join through the Worker when stored minutes are already spent', async () => {
		const store = new MemoryCallStore();
		await store.addUsage('2026-12', 2000, 1);
		const response = await handleCallsRequest({
			request: jsonRequest('/calls/join', { roomName: 'Table', displayName: 'Dan' }),
			env: {
				REALTIME_APP_ID: 'app-id',
				REALTIME_APP_SECRET: SECRET
			},
			store,
			now: () => Date.UTC(2026, 11, 28)
		});
		expect(response.status).toBe(429);
		const body = (await response.json()) as { error: string };
		expect(body.error).toMatch(/minute budget/i);
		expect(JSON.stringify(body)).not.toContain(SECRET);
	});
});

describe('browser secret rejection', () => {
	it('detects a request that tries to send the app secret', () => {
		expect(requestTriesToSendSecret({ roomName: 'Table', appSecret: SECRET }, SECRET)).toBe(true);
		expect(requestTriesToSendSecret({ REALTIME_APP_SECRET: SECRET }, SECRET)).toBe(true);
		expect(requestTriesToSendSecret({ nested: { secret: 'x' } })).toBe(true);
		expect(requestTriesToSendSecret({ roomName: 'Table', displayName: 'Dan' }, SECRET)).toBe(false);
	});

	it('rejects a join request that includes the app secret', async () => {
		const store = new MemoryCallStore();
		const response = await handleCallsRequest({
			request: jsonRequest('/calls/join', {
				roomName: 'Table',
				displayName: 'Dan',
				appSecret: SECRET
			}),
			env: {
				REALTIME_APP_ID: 'app-id',
				REALTIME_APP_SECRET: SECRET
			},
			store
		});
		expect(response.status).toBe(400);
		const body = (await response.json()) as { error: string };
		expect(body.error).toMatch(/must not send the app secret/i);
		expect(JSON.stringify(body)).not.toContain(SECRET);
	});

	it('rejects a join request that includes REALTIME_APP_SECRET', async () => {
		const response = await handleCallsRequest({
			request: jsonRequest('/calls/join', {
				roomName: 'Table',
				displayName: 'Dan',
				REALTIME_APP_SECRET: 'anything'
			}),
			env: {
				REALTIME_APP_ID: 'app-id',
				REALTIME_APP_SECRET: SECRET
			},
			store: new MemoryCallStore()
		});
		expect(response.status).toBe(400);
	});
});

describe('room polling credentials', () => {
	it('accepts member credentials in a POST body', async () => {
		const store = new MemoryCallStore();
		const env = { REALTIME_APP_ID: 'app-id', REALTIME_APP_SECRET: SECRET };
		const now = () => Date.UTC(2026, 11, 28);
		const joinedResponse = await handleCallsRequest({
			request: jsonRequest('/calls/join', { roomName: 'Table', displayName: 'Dan' }),
			env,
			store,
			now
		});
		expect(joinedResponse.status).toBe(200);
		const joined = (await joinedResponse.json()) as { memberId: string; memberToken: string };
		const response = await handleCallsRequest({
			request: jsonRequest('/calls/room', {
				memberId: joined.memberId,
				memberToken: joined.memberToken
			}),
			env,
			store,
			now
		});
		expect(response.status).toBe(200);
	});
});

describe('SFU fetch binding', () => {
	it('uses globalThis as the fetch receiver during publish', async () => {
		const receivers: unknown[] = [];
		const urls: string[] = [];
		const mockFetch = function (this: unknown, input: string) {
			receivers.push(this);
			urls.push(input);
			if (this !== globalThis) throw new TypeError('Illegal invocation');
			const body = input.endsWith('/sessions/new')
				? { sessionId: 'session-1' }
				: {
						tracks: [{ mid: '0', trackName: 'microphone' }],
						sessionDescription: { type: 'answer', sdp: 'answer' }
					};
			return Promise.resolve(
				new Response(JSON.stringify(body), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
			);
		};
		vi.stubGlobal('fetch', mockFetch);
		try {
			const store = new MemoryCallStore();
			const env = { REALTIME_APP_ID: 'app-id', REALTIME_APP_SECRET: SECRET };
			const now = () => Date.UTC(2026, 11, 28);
			const joinedResponse = await handleCallsRequest({
				request: jsonRequest('/calls/join', { roomName: 'Table', displayName: 'Dan' }),
				env,
				store,
				now
			});
			expect(joinedResponse.status).toBe(200);
			const joined = (await joinedResponse.json()) as { memberId: string; memberToken: string };
			const response = await handleCallsRequest({
				request: jsonRequest('/calls/publish', {
					memberId: joined.memberId,
					memberToken: joined.memberToken,
					sessionDescription: { type: 'offer', sdp: 'offer' },
					tracks: [{ mid: '0', trackName: 'microphone', kind: 'audio' }]
				}),
				env,
				store,
				now
			});
			expect(response.status).toBe(200);
			expect(receivers).toEqual([globalThis, globalThis]);
			expect(urls).toHaveLength(2);
			expect(urls[0]).toContain('/sessions/new');
			expect(urls[1]).toContain('/sessions/session-1/tracks/new');
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
