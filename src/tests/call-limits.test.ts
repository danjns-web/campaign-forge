import { describe, expect, it } from 'vitest';
import { handleCallsRequest } from '../../live/calls/handler.ts';
import { MemoryCallStore } from '../../live/calls/store.ts';
import {
	HEARTBEAT_WRITE_INTERVAL_MS,
	MAX_CALL_CONFIRM_GRACE_MS,
	MAX_CALL_MS,
	STALE_MEMBER_MS,
	sha256Hex
} from '../../live/calls/budget.ts';
import type { CallStore, RoomMember } from '../../live/calls/types.ts';
import {
	HIDDEN_LEAVE_MS,
	IDLE_COUNTDOWN_MS,
	IDLE_PROMPT_MS,
	MAX_CALL_COUNTDOWN_MS,
	MAX_CALL_MS as CLIENT_MAX_CALL_MS
} from '../lib/calls/limits.ts';

const SECRET = 'test-realtime-secret-value';
const env = { REALTIME_APP_ID: 'app-id', REALTIME_APP_SECRET: SECRET };
const HOUR = 60 * 60_000;

function post(path: string, body: unknown): Request {
	return new Request(`https://campaign-forge.test${path}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
}

class CountingStore implements CallStore {
	writes = 0;
	constructor(private inner: MemoryCallStore) {}
	ensureReady() {
		this.writes += 1;
		return this.inner.ensureReady();
	}
	getUsage(month: string) {
		return this.inner.getUsage(month);
	}
	addUsage(month: string, minutes: number, gb: number) {
		this.writes += 1;
		return this.inner.addUsage(month, minutes, gb);
	}
	listMembers(room: string) {
		return this.inner.listMembers(room);
	}
	listAllMembers() {
		return this.inner.listAllMembers();
	}
	getMember(id: string) {
		return this.inner.getMember(id);
	}
	putMember(member: RoomMember) {
		this.writes += 1;
		return this.inner.putMember(member);
	}
	deleteMember(id: string) {
		this.writes += 1;
		return this.inner.deleteMember(id);
	}
}

async function seed(store: MemoryCallStore, joinedAt: number, lastSeen = joinedAt): Promise<void> {
	await store.putMember({
		id: 'member-1',
		roomName: 'campaign-forge-check',
		displayName: 'iPad',
		tokenHash: await sha256Hex('token-1'),
		publisherSessionId: null,
		subscriberSessionId: null,
		publications: [],
		subscribed: [],
		publisherMids: [],
		subscriberMids: [],
		joinedAt,
		lastSeen,
		usageCountedUntil: joinedAt
	});
}

const creds = { memberId: 'member-1', memberToken: 'token-1' };

describe('call timeout constants', () => {
	it('uses the limits Dan asked for', () => {
		expect(HIDDEN_LEAVE_MS).toBe(2 * 60_000);
		expect(IDLE_PROMPT_MS).toBe(30 * 60_000);
		expect(IDLE_COUNTDOWN_MS).toBe(60_000);
		expect(CLIENT_MAX_CALL_MS).toBe(4 * HOUR);
		expect(MAX_CALL_COUNTDOWN_MS).toBe(5 * 60_000);
		expect(MAX_CALL_MS).toBe(4 * HOUR);
		expect(MAX_CALL_CONFIRM_GRACE_MS).toBe(5 * 60_000);
		expect(STALE_MEMBER_MS).toBeGreaterThan(HIDDEN_LEAVE_MS);
		expect(STALE_MEMBER_MS).toBeGreaterThan(HEARTBEAT_WRITE_INTERVAL_MS);
	});
});

describe('polling does not flood D1', () => {
	it('repeated heartbeats and room reads inside the write interval do no writes', async () => {
		const inner = new MemoryCallStore();
		const t0 = Date.UTC(2026, 11, 30, 12);
		await seed(inner, t0);
		const store = new CountingStore(inner);
		let now = t0 + 1_000;
		for (let i = 0; i < 20; i += 1) {
			const beat = await handleCallsRequest({ request: post('/calls/heartbeat', creds), env, store, now: () => now });
			expect(beat.status).toBe(200);
			const room = await handleCallsRequest({ request: post('/calls/room', creds), env, store, now: () => now });
			expect(room.status).toBe(200);
			now += 1_000;
		}
		expect(store.writes).toBe(0);
	});

	it('refreshes presence at most once per write interval', async () => {
		const inner = new MemoryCallStore();
		const t0 = Date.UTC(2026, 11, 30, 12);
		await seed(inner, t0);
		const store = new CountingStore(inner);
		const beat = await handleCallsRequest({
			request: post('/calls/heartbeat', creds),
			env,
			store,
			now: () => t0 + HEARTBEAT_WRITE_INTERVAL_MS
		});
		expect(beat.status).toBe(200);
		expect(store.writes).toBe(1);
	});
});

describe('four hour window', () => {
	it('returns 410 with no writes when the window and grace have passed without Keep going', async () => {
		const inner = new MemoryCallStore();
		await seed(inner, Date.UTC(2026, 11, 29, 17, 36, 52), Date.UTC(2026, 11, 30, 18, 7, 32));
		const store = new CountingStore(inner);
		const now = Date.UTC(2026, 11, 30, 23, 30);
		const beat = await handleCallsRequest({ request: post('/calls/heartbeat', creds), env, store, now: () => now });
		expect(beat.status).toBe(410);
		const room = await handleCallsRequest({ request: post('/calls/room', creds), env, store, now: () => now });
		expect(room.status).toBe(410);
		expect(store.writes).toBe(0);
	});

	it('does not refuse during the five minute confirmation grace', async () => {
		const inner = new MemoryCallStore();
		const joined = Date.UTC(2026, 11, 30, 8);
		await seed(inner, joined, joined + MAX_CALL_MS);
		const beat = await handleCallsRequest({
			request: post('/calls/heartbeat', creds),
			env,
			store: inner,
			now: () => joined + MAX_CALL_MS + 60_000
		});
		expect(beat.status).toBe(200);
	});

	it('Keep going resets the window so a confirmed session is not cut off', async () => {
		const inner = new MemoryCallStore();
		const joined = Date.UTC(2026, 11, 30, 8);
		await seed(inner, joined, joined + MAX_CALL_MS);
		const confirmAt = joined + MAX_CALL_MS + 60_000;
		const confirmed = await handleCallsRequest({
			request: post('/calls/continue', creds),
			env,
			store: inner,
			now: () => confirmAt
		});
		expect(confirmed.status).toBe(200);
		const later = await handleCallsRequest({
			request: post('/calls/heartbeat', creds),
			env,
			store: inner,
			now: () => confirmAt + MAX_CALL_MS + 60_000
		});
		expect(later.status).toBe(200);
		const expired = await handleCallsRequest({
			request: post('/calls/heartbeat', creds),
			env,
			store: inner,
			now: () => confirmAt + MAX_CALL_MS + MAX_CALL_CONFIRM_GRACE_MS + 1
		});
		expect(expired.status).toBe(410);
	});
});

describe('stale member cleanup', () => {
	it('removes a stale member on join and caps its usage at last_seen plus the stale window', async () => {
		const inner = new MemoryCallStore();
		const joined = Date.UTC(2026, 11, 30, 10);
		const lastSeen = joined + 10 * 60_000;
		await seed(inner, joined, lastSeen);
		const now = lastSeen + 3 * HOUR;
		const response = await handleCallsRequest({
			request: post('/calls/join', { roomName: 'Table', displayName: 'Dan' }),
			env,
			store: inner,
			now: () => now
		});
		expect(response.status).toBe(200);
		expect(await inner.getMember('member-1')).toBeNull();
		const usage = await inner.getUsage('2026-12');
		const cappedMinutes = (lastSeen + STALE_MEMBER_MS - joined) / 60_000;
		expect(usage.minutes).toBeCloseTo(cappedMinutes, 5);
	});
});
