import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	HIDDEN_LEAVE_MS,
	HIDDEN_LEFT_MESSAGE,
	IDLE_COUNTDOWN_MS,
	IDLE_PROMPT_MS,
	MAX_CALL_COUNTDOWN_MS,
	MAX_CALL_MS
} from '../lib/calls/limits.ts';

type Handler = () => void;
const listeners = new Map<string, Set<Handler>>();
function add(type: string, fn: Handler) {
	if (!listeners.has(type)) listeners.set(type, new Set());
	listeners.get(type)!.add(fn);
}
function remove(type: string, fn: Handler) {
	listeners.get(type)?.delete(fn);
}
function fire(type: string) {
	for (const fn of [...(listeners.get(type) ?? [])]) fn();
}

const doc = { visibilityState: 'visible', addEventListener: add, removeEventListener: remove };
const win = { addEventListener: add, removeEventListener: remove };

let requests: string[] = [];

class FakePeer {
	iceGatheringState = 'complete';
	localDescription = { type: 'offer', sdp: 'v=0' };
	addTransceiver(_track: unknown, _init: unknown) {
		return { mid: '0' };
	}
	async createOffer() {
		return this.localDescription;
	}
	async setLocalDescription() {}
	async setRemoteDescription() {}
	addEventListener() {}
	removeEventListener() {}
	getSenders() {
		return [];
	}
	close() {}
}

function track() {
	return { kind: 'audio', enabled: true, stop() {} };
}

beforeEach(() => {
	vi.useFakeTimers();
	listeners.clear();
	requests = [];
	doc.visibilityState = 'visible';
	vi.stubGlobal('document', doc);
	vi.stubGlobal('window', win);
	vi.stubGlobal('RTCPeerConnection', FakePeer);
	vi.stubGlobal('navigator', {
		mediaDevices: {
			getUserMedia: async () => ({
				getTracks: () => [track()],
				getAudioTracks: () => [track()],
				getVideoTracks: () => []
			}),
			enumerateDevices: async () => []
		}
	});
	vi.stubGlobal('fetch', async (input: string) => {
		const path = String(input);
		requests.push(path);
		if (path.endsWith('/calls/join')) {
			return Response.json({
				memberId: 'm1',
				memberToken: 't1',
				roomName: 'Table',
				displayName: 'Dan',
				iceServers: [],
				participants: []
			});
		}
		if (path.endsWith('/calls/publish')) {
			return Response.json({
				sessionId: 's1',
				sessionDescription: { type: 'answer', sdp: 'v=0' },
				requiresImmediateRenegotiation: false,
				tracks: [{ mid: '0' }]
			});
		}
		if (path.endsWith('/calls/continue')) return Response.json({ ok: true, callWindowStart: Date.now() });
		return Response.json({ ok: true, participants: [], tracks: [], sessionId: null, requiresImmediateRenegotiation: false });
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function joinedSession() {
	const { CallSession } = await import('../lib/calls/session.ts');
	const session = new CallSession();
	await session.join('Table', 'Dan');
	return session;
}

function heartbeats() {
	return requests.filter((p) => p.endsWith('/calls/heartbeat')).length;
}

describe('client call timeouts', () => {
	it('joins in the test harness', async () => {
		const session = await joinedSession();
		expect(session.snapshot().joined, session.snapshot().error ?? '').toBe(true);
	});

	it('pauses polling while hidden and resumes if it returns within 2 minutes', async () => {
		const session = await joinedSession();
		doc.visibilityState = 'hidden';
		fire('visibilitychange');
		requests = [];
		await vi.advanceTimersByTimeAsync(60_000);
		expect(heartbeats()).toBe(0);
		expect(session.snapshot().joined).toBe(true);
		doc.visibilityState = 'visible';
		fire('visibilitychange');
		await vi.advanceTimersByTimeAsync(3_000);
		expect(heartbeats()).toBeGreaterThan(0);
	});

	it('leaves after more than 2 minutes hidden and offers Rejoin', async () => {
		const session = await joinedSession();
		doc.visibilityState = 'hidden';
		fire('visibilitychange');
		await vi.advanceTimersByTimeAsync(HIDDEN_LEAVE_MS + 1_000);
		doc.visibilityState = 'visible';
		fire('visibilitychange');
		await vi.advanceTimersByTimeAsync(10);
		const snap = session.snapshot();
		expect(snap.joined).toBe(false);
		expect(snap.rejoinAvailable).toBe(true);
		expect(snap.notice).toBe(HIDDEN_LEFT_MESSAGE);
		expect(requests.some((p) => p.endsWith('/calls/leave'))).toBe(true);
	});

	it('asks "Are you still there?" after 30 idle minutes and leaves after the 60 second countdown', async () => {
		const session = await joinedSession();
		await vi.advanceTimersByTimeAsync(IDLE_PROMPT_MS + 10);
		expect(session.snapshot().prompt?.kind).toBe('idle');
		expect(session.snapshot().prompt?.message).toBe('Are you still there?');
		await vi.advanceTimersByTimeAsync(IDLE_COUNTDOWN_MS + 10);
		expect(session.snapshot().joined).toBe(false);
	});

	it('"I\'m here" clears the idle prompt and keeps the call', async () => {
		const session = await joinedSession();
		await vi.advanceTimersByTimeAsync(IDLE_PROMPT_MS + 10);
		await session.confirmPresent();
		expect(session.snapshot().prompt).toBeNull();
		await vi.advanceTimersByTimeAsync(IDLE_COUNTDOWN_MS + 10);
		expect(session.snapshot().joined).toBe(true);
	});

	it('at 4 hours asks to keep going, extends on Keep going, and repeats', async () => {
		const session = await joinedSession();
		// Keep the idle prompt away by interacting regularly.
		for (let t = 0; t < MAX_CALL_MS; t += 10 * 60_000) {
			await vi.advanceTimersByTimeAsync(10 * 60_000);
			fire('click');
		}
		await vi.advanceTimersByTimeAsync(10);
		expect(session.snapshot().prompt?.kind).toBe('max-call');
		expect(session.snapshot().prompt?.message).toBe('This call has been running for 4 hours. Keep going?');
		await session.keepGoing();
		expect(requests.some((p) => p.endsWith('/calls/continue'))).toBe(true);
		expect(session.snapshot().prompt).toBeNull();
		expect(session.snapshot().joined).toBe(true);
		for (let t = 0; t < MAX_CALL_MS; t += 10 * 60_000) {
			await vi.advanceTimersByTimeAsync(10 * 60_000);
			fire('click');
		}
		await vi.advanceTimersByTimeAsync(10);
		expect(session.snapshot().prompt?.kind).toBe('max-call');
	});

	it('leaves if nobody answers the 4 hour prompt within 5 minutes', async () => {
		const session = await joinedSession();
		for (let t = 0; t < MAX_CALL_MS; t += 10 * 60_000) {
			await vi.advanceTimersByTimeAsync(10 * 60_000);
			fire('click');
		}
		await vi.advanceTimersByTimeAsync(10);
		expect(session.snapshot().prompt?.kind).toBe('max-call');
		await vi.advanceTimersByTimeAsync(MAX_CALL_COUNTDOWN_MS + 10);
		expect(session.snapshot().joined).toBe(false);
	});
});
