import {
	CALL_LIMIT_ERROR,
	decideStartCall,
	estimateGb,
	HEARTBEAT_WRITE_INTERVAL_MS,
	monthKey,
	MAX_CALL_CONFIRM_GRACE_MS,
	MAX_CALL_MS,
	parseBudget,
	projectedUsage,
	randomToken,
	requestTriesToSendSecret,
	sha256Hex,
	STALE_MEMBER_MS,
	minutesBetween
} from './budget.ts';
import { SfuClient, SfuError } from './sfu.ts';
import { D1CallStore } from './store.ts';
import type {
	CallEnv,
	CallStore,
	D1Like,
	FetchLike,
	Publication,
	RoomMember,
	SessionDescription
} from './types.ts';

const ICE_SERVERS = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const ROOM_NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,62}$/;
const DISPLAY_NAME = /^[A-Za-z0-9][A-Za-z0-9 _.'-]{0,38}$/;
const d1Stores = new WeakMap<D1Like, D1CallStore>();
const readyStores = new WeakMap<CallStore, Promise<void>>();

export interface HandlerOptions {
	request: Request;
	env: CallEnv;
	store?: CallStore;
	fetchFn?: FetchLike;
	now?: () => number;
}

export async function handleCallsRequest(options: HandlerOptions): Promise<Response> {
	const now = options.now ?? Date.now;
	const url = new URL(options.request.url);
	const action = actionFromPath(url.pathname);
	if (!action) {
		return json({ error: 'Unknown call action.' }, 404);
	}

	if (options.request.method === 'GET' && action === 'room') {
		const store = await resolveStore(options);
		if (store instanceof Response) return store;
		return handleRoom(options, store, url, now);
	}
	if (options.request.method !== 'POST') {
		return json({ error: 'Use POST for this call action.' }, 405);
	}

	let body: unknown = {};
	const text = await options.request.text();
	if (text) {
		try {
			body = JSON.parse(text) as unknown;
		} catch {
			return json({ error: 'The request body must be JSON.' }, 400);
		}
	}

	if (requestTriesToSendSecret(body, options.env.REALTIME_APP_SECRET)) {
		return json({ error: 'The browser must not send the app secret or app id.' }, 400);
	}

	const store = await resolveStore(options);
	if (store instanceof Response) return store;

	// These two polling actions are read-only unless heartbeat is due to refresh
	// presence. In particular, neither may initialise or clean the D1 tables.
	if (action === 'room') return handleRoom(options, store, url, now, body);
	if (action === 'heartbeat') return handleHeartbeat(options, store, body, now);

	const writeActions = new Set(['join', 'publish', 'subscribe', 'renegotiate', 'leave', 'continue']);
	if (!writeActions.has(action)) {
		return json({ error: 'Unknown call action.' }, 404);
	}

	await ensureReadyOnce(store);
	// Cleanup is deliberately best-effort: a failed cleanup must not prevent a
	// join or another legitimate write from succeeding. Leave excludes the
	// member being removed so its own accounting and deletion still run.
	const parsed = asRecord(body);
	const excludeMemberId =
		action === 'leave' && typeof parsed.memberId === 'string' ? parsed.memberId : undefined;
	await expireStaleMembersBestEffort(store, options, now(), excludeMemberId);

	switch (action) {
		case 'join':
			return handleJoin(options, store, body, now);
		case 'publish':
			return handlePublish(options, store, body, now);
		case 'subscribe':
			return handleSubscribe(options, store, body, now);
		case 'renegotiate':
			return handleRenegotiate(options, store, body, now);
		case 'leave':
			return handleLeave(options, store, body, now);
		case 'continue':
			return handleContinue(options, store, body, now);
		default:
			return json({ error: 'Unknown call action.' }, 404);
	}
}

function actionFromPath(pathname: string): string | null {
	const parts = pathname.split('/').filter(Boolean);
	if (parts[0] !== 'calls') return null;
	return parts[1] ?? null;
}

async function resolveStore(options: HandlerOptions): Promise<CallStore | Response> {
	if (options.store) return options.store;
	if (!options.env.DB) {
		return json({ error: 'Call storage is not bound on this server.' }, 503);
	}
	let store = d1Stores.get(options.env.DB);
	if (!store) {
		store = new D1CallStore(options.env.DB);
		d1Stores.set(options.env.DB, store);
	}
	return store;
}

function ensureReadyOnce(store: CallStore): Promise<void> {
	let pending = readyStores.get(store);
	if (!pending) {
		pending = store.ensureReady();
		readyStores.set(store, pending);
	}
	return pending;
}

function credentials(env: CallEnv): { appId: string; appSecret: string } | Response {
	const appId = env.REALTIME_APP_ID?.trim();
	const appSecret = env.REALTIME_APP_SECRET?.trim();
	if (!appId || !appSecret) {
		return json(
			{
				error:
					'Calls are not configured. Set Worker secrets REALTIME_APP_ID and REALTIME_APP_SECRET.'
			},
			503
		);
	}
	return { appId, appSecret };
}

function sfu(options: HandlerOptions): SfuClient | Response {
	const creds = credentials(options.env);
	if (creds instanceof Response) return creds;
	return new SfuClient(creds.appId, creds.appSecret, options.fetchFn);
}

async function handleJoin(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const creds = credentials(options.env);
	if (creds instanceof Response) return creds;

	const parsed = asRecord(body);
	const roomName = typeof parsed.roomName === 'string' ? parsed.roomName.trim() : '';
	const displayName = typeof parsed.displayName === 'string' ? parsed.displayName.trim() : '';
	if (!ROOM_NAME.test(roomName)) {
		return json({ error: 'Enter a room name using letters, numbers, spaces, hyphens or underscores.' }, 400);
	}
	if (!DISPLAY_NAME.test(displayName)) {
		return json({ error: 'Enter a display name using letters, numbers, spaces or simple punctuation.' }, 400);
	}

	const t = now();
	const month = monthKey(t);
	const stored = await store.getUsage(month);
	const members = await store.listAllMembers();
	const usage = projectedUsage(stored, members, t);
	const decision = decideStartCall(usage, parseBudget(options.env));
	if (!decision.allowed) {
		return json({ error: decision.reason, usage: publicUsage(decision.usage, decision.budget) }, 429);
	}

	const memberToken = randomToken();
	const member: RoomMember = {
		id: crypto.randomUUID(),
		roomName,
		displayName,
		tokenHash: await sha256Hex(memberToken),
		publisherSessionId: null,
		subscriberSessionId: null,
		publications: [],
		subscribed: [],
		publisherMids: [],
		subscriberMids: [],
		joinedAt: t,
		lastSeen: t,
		usageCountedUntil: t
	};
	await store.putMember(member);

	return json({
		memberId: member.id,
		memberToken,
		roomName,
		displayName,
		iceServers: ICE_SERVERS,
		participants: await publicParticipants(store, roomName, member.id)
	});
}

async function handlePublish(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const client = sfu(options);
	if (client instanceof Response) return client;
	const auth = await requireMember(store, body, now());
	if (auth instanceof Response) return auth;
	const { member } = auth;

	const parsed = asRecord(body);
	const sessionDescription = readSessionDescription(parsed.sessionDescription, 'offer');
	if (!sessionDescription) {
		return json({ error: 'Publishing needs a local offer.' }, 400);
	}
	const tracks = readLocalTracks(parsed.tracks);
	if (!tracks) {
		return json({ error: 'Publishing needs camera or microphone track details.' }, 400);
	}

	try {
		if (!member.publisherSessionId) {
			member.publisherSessionId = await client.createSession();
		}
		const result = await client.publishTracks(member.publisherSessionId, sessionDescription, tracks);
		const publications: Publication[] = [];
		const mids: string[] = [];
		for (const [index, track] of (result.tracks ?? []).entries()) {
			if (track.errorCode) continue;
			const requested = tracks[index];
			const trackName = track.trackName ?? requested?.trackName;
			const mid = track.mid ?? requested?.mid;
			if (!trackName || !mid || !member.publisherSessionId) continue;
			publications.push({
				sessionId: member.publisherSessionId,
				trackName,
				kind: requested?.kind ?? 'audio'
			});
			mids.push(mid);
		}
		if (publications.length === 0) {
			return json({ error: 'The media server did not accept the published tracks.' }, 502);
		}
		member.publications = publications;
		member.publisherMids = mids;
		member.lastSeen = now();
		await store.putMember(member);
		return json({
			sessionId: member.publisherSessionId,
			sessionDescription: result.sessionDescription,
			requiresImmediateRenegotiation: Boolean(result.requiresImmediateRenegotiation),
			tracks: result.tracks ?? []
		});
	} catch (error) {
		return sfuFailure(error);
	}
}

async function handleSubscribe(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const client = sfu(options);
	if (client instanceof Response) return client;
	const auth = await requireMember(store, body, now());
	if (auth instanceof Response) return auth;
	const { member } = auth;

	const others = (await store.listMembers(member.roomName)).filter((m) => m.id !== member.id);
	const wanted: Publication[] = [];
	for (const other of others) {
		for (const publication of other.publications) {
			const key = publicationKey(publication);
			if (!member.subscribed.includes(key)) wanted.push(publication);
		}
	}
	if (wanted.length === 0) {
		return json({
			sessionId: member.subscriberSessionId,
			tracks: [],
			requiresImmediateRenegotiation: false,
			participants: await publicParticipants(store, member.roomName, member.id)
		});
	}

	try {
		if (!member.subscriberSessionId) {
			member.subscriberSessionId = await client.createSession();
		}
		const result = await client.subscribeTracks(
			member.subscriberSessionId,
			wanted.map((publication) => ({
				sessionId: publication.sessionId,
				trackName: publication.trackName
			}))
		);
		const mapped = [];
		for (const [index, track] of (result.tracks ?? []).entries()) {
			if (track.errorCode) continue;
			const publication = wanted[index];
			if (!publication || !track.mid) continue;
			member.subscribed.push(publicationKey(publication));
			member.subscriberMids.push(track.mid);
			mapped.push({
				mid: track.mid,
				sessionId: publication.sessionId,
				trackName: publication.trackName,
				kind: publication.kind,
				memberId: others.find((other) =>
					other.publications.some((item) => publicationKey(item) === publicationKey(publication))
				)?.id
			});
		}
		member.lastSeen = now();
		await store.putMember(member);
		return json({
			sessionId: member.subscriberSessionId,
			sessionDescription: result.sessionDescription,
			requiresImmediateRenegotiation: Boolean(result.requiresImmediateRenegotiation),
			tracks: mapped,
			participants: await publicParticipants(store, member.roomName, member.id)
		});
	} catch (error) {
		return sfuFailure(error);
	}
}

async function handleRenegotiate(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const client = sfu(options);
	if (client instanceof Response) return client;
	const auth = await requireMember(store, body, now());
	if (auth instanceof Response) return auth;
	const parsed = asRecord(body);
	const role = parsed.role === 'publish' ? 'publish' : parsed.role === 'subscribe' ? 'subscribe' : null;
	const sessionDescription = readSessionDescription(parsed.sessionDescription, 'answer');
	if (!role || !sessionDescription) {
		return json({ error: 'Renegotiation needs a role and a local answer.' }, 400);
	}
	const sessionId =
		role === 'publish' ? auth.member.publisherSessionId : auth.member.subscriberSessionId;
	if (!sessionId) {
		return json({ error: 'There is no media session to renegotiate.' }, 409);
	}
	try {
		await client.renegotiate(sessionId, sessionDescription);
		auth.member.lastSeen = now();
		await store.putMember(auth.member);
		return json({ ok: true });
	} catch (error) {
		return sfuFailure(error);
	}
}

async function handleHeartbeat(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const t = now();
	const auth = await requireMember(store, body, t);
	if (auth instanceof Response) return auth;
	if (callLimitReached(auth.member, t)) return callLimitResponse();

	// Presence is refreshed at most once per interval. Usage is accounted when
	// a member leaves or is cleaned up, not on every polling request.
	if (t - auth.member.lastSeen >= HEARTBEAT_WRITE_INTERVAL_MS) {
		auth.member.lastSeen = t;
		await store.putMember(auth.member);
	}
	return json({
		ok: true,
		participants: await publicParticipants(store, auth.member.roomName, auth.member.id)
	});
}

async function handleContinue(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const t = now();
	const auth = await requireMember(store, body, t);
	if (auth instanceof Response) return auth;
	// Keep going starts a new four-hour window. joined_at stores that window start,
	// so no schema change is needed on the production table.
	auth.member.joinedAt = t;
	auth.member.lastSeen = t;
	await store.putMember(auth.member);
	return json({ ok: true, callWindowStart: t });
}

async function handleLeave(
	options: HandlerOptions,
	store: CallStore,
	body: unknown,
	now: () => number
): Promise<Response> {
	const t = now();
	const auth = await requireMember(store, body, t);
	if (auth instanceof Response) return auth;
	await closeMemberMedia(options, auth.member);
	await accrueMember(store, auth.member, t);
	await store.deleteMember(auth.member.id);
	return json({ ok: true });
}

async function handleRoom(
	options: HandlerOptions,
	store: CallStore,
	url: URL,
	now: () => number,
	body?: unknown
): Promise<Response> {
	const parsed = asRecord(body);
	const memberId =
		typeof parsed.memberId === 'string' ? parsed.memberId : (url.searchParams.get('memberId') ?? '');
	const memberToken =
		typeof parsed.memberToken === 'string'
			? parsed.memberToken
			: (url.searchParams.get('memberToken') ?? '');
	if (requestTriesToSendSecret({ memberId, memberToken }, options.env.REALTIME_APP_SECRET)) {
		return json({ error: 'The browser must not send the app secret or app id.' }, 400);
	}
	const t = now();
	const auth = await requireMember(store, { memberId, memberToken }, t);
	if (auth instanceof Response) return auth;
	if (callLimitReached(auth.member, t)) return callLimitResponse();

	// Room presence is a read-only refresh of the participant list.
	return json({
		participants: await publicParticipants(store, auth.member.roomName, auth.member.id)
	});
}

async function requireMember(
	store: CallStore,
	body: unknown,
	_now: number
): Promise<{ member: RoomMember } | Response> {
	const parsed = asRecord(body);
	const memberId = typeof parsed.memberId === 'string' ? parsed.memberId : '';
	const memberToken = typeof parsed.memberToken === 'string' ? parsed.memberToken : '';
	const member = memberId ? await store.getMember(memberId) : null;
	if (!member || member.tokenHash !== (await sha256Hex(memberToken))) {
		return json({ error: 'Join the room before using call controls.' }, 401);
	}
	// Authentication must not mutate presence: heartbeat applies its own
	// throttled write, and room presence never writes.
	return { member };
}

function callLimitReached(member: RoomMember, now: number): boolean {
	// joined_at is the start of the current four-hour window. Keep going resets it.
	return now > member.joinedAt + MAX_CALL_MS + MAX_CALL_CONFIRM_GRACE_MS;
}

function callLimitResponse(): Response {
	return json({ error: CALL_LIMIT_ERROR }, 410);
}

async function expireStaleMembersBestEffort(
	store: CallStore,
	options: HandlerOptions,
	now: number,
	excludeMemberId?: string
): Promise<void> {
	try {
		const members = await store.listAllMembers();
		for (const member of members) {
			if (member.id === excludeMemberId) continue;
			if (now - member.lastSeen <= STALE_MEMBER_MS) continue;
			try {
				await closeMemberMedia(options, member);
			} catch {
				// Media cleanup is best-effort too.
			}
			const usageUntil = Math.min(now, member.lastSeen + STALE_MEMBER_MS);
			try {
				await accrueMember(store, member, usageUntil);
			} catch {
				// Still remove the stale membership if usage accounting fails.
			}
			try {
				await store.deleteMember(member.id);
			} catch {
				// A later write path can retry cleanup.
			}
		}
	} catch {
		// Cleanup must never turn a valid write path into a failure.
	}
}

async function accrueMember(store: CallStore, member: RoomMember, now: number): Promise<void> {
	const minutes = minutesBetween(member.usageCountedUntil, now);
	if (minutes <= 0) return;
	await store.addUsage(monthKey(now), minutes, estimateGb(minutes));
	member.usageCountedUntil = now;
}

async function closeMemberMedia(options: HandlerOptions, member: RoomMember): Promise<void> {
	const client = sfu(options);
	if (client instanceof Response) return;
	try {
		if (member.publisherSessionId) {
			await client.closeTracks(member.publisherSessionId, member.publisherMids);
		}
		if (member.subscriberSessionId) {
			await client.closeTracks(member.subscriberSessionId, member.subscriberMids);
		}
	} catch {
		// Leaving still removes local membership if the SFU close fails.
	}
}

async function publicParticipants(store: CallStore, roomName: string, selfId: string) {
	const members = await store.listMembers(roomName);
	return members.map((member) => ({
		id: member.id,
		displayName: member.displayName,
		self: member.id === selfId,
		publications: member.publications.map((publication) => ({
			sessionId: publication.sessionId,
			trackName: publication.trackName,
			kind: publication.kind
		}))
	}));
}

function publicUsage(
	usage: { minutes: number; estimatedGb: number; month: string },
	budget: { monthlyMinutes: number; monthlyGb: number }
) {
	return {
		month: usage.month,
		minutes: usage.minutes,
		estimatedGb: usage.estimatedGb,
		monthlyMinuteBudget: budget.monthlyMinutes,
		monthlyGbBudget: budget.monthlyGb
	};
}

function publicationKey(publication: Publication): string {
	return `${publication.sessionId}:${publication.trackName}`;
}

function readSessionDescription(value: unknown, expected: 'offer' | 'answer'): SessionDescription | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as Record<string, unknown>;
	if (record.type !== expected || typeof record.sdp !== 'string' || !record.sdp) return null;
	return { type: expected, sdp: record.sdp };
}

function readLocalTracks(
	value: unknown
): { mid: string; trackName: string; kind: 'audio' | 'video' }[] | null {
	if (!Array.isArray(value) || value.length === 0) return null;
	const tracks: { mid: string; trackName: string; kind: 'audio' | 'video' }[] = [];
	for (const item of value) {
		if (!item || typeof item !== 'object') return null;
		const record = item as Record<string, unknown>;
		if (typeof record.mid !== 'string' || typeof record.trackName !== 'string') return null;
		const kind = record.kind === 'video' ? 'video' : record.kind === 'audio' ? 'audio' : null;
		if (!kind) return null;
		tracks.push({ mid: record.mid, trackName: record.trackName, kind });
	}
	return tracks;
}

function asRecord(body: unknown): Record<string, unknown> {
	if (body && typeof body === 'object' && !Array.isArray(body)) {
		return body as Record<string, unknown>;
	}
	return {};
}

function sfuFailure(error: unknown): Response {
	if (error instanceof SfuError) {
		return json({ error: error.message }, 502);
	}
	return json({ error: 'The media server could not be reached.' }, 502);
}

function json(body: unknown, status = 200): Response {
	return Response.json(body, { status });
}
