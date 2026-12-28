/** Shared types for the Realtime SFU call Worker. */

export interface SessionDescription {
	type: 'offer' | 'answer';
	sdp: string;
}

export interface Publication {
	sessionId: string;
	trackName: string;
	kind: 'audio' | 'video';
}

export interface RoomMember {
	id: string;
	roomName: string;
	displayName: string;
	tokenHash: string;
	publisherSessionId: string | null;
	subscriberSessionId: string | null;
	publications: Publication[];
	subscribed: string[];
	publisherMids: string[];
	subscriberMids: string[];
	joinedAt: number;
	lastSeen: number;
	usageCountedUntil: number;
}

export interface MonthUsage {
	month: string;
	minutes: number;
	estimatedGb: number;
}

export interface CallBudget {
	monthlyMinutes: number;
	monthlyGb: number;
}

export interface CallEnv {
	REALTIME_APP_ID?: string;
	REALTIME_APP_SECRET?: string;
	CALL_MONTHLY_MINUTE_BUDGET?: string;
	CALL_MONTHLY_GB_BUDGET?: string;
	DB?: D1Like;
}

export interface D1Like {
	prepare(query: string): D1StatementLike;
}

export interface D1StatementLike {
	bind(...values: unknown[]): D1StatementLike;
	first<T = unknown>(column?: string): Promise<T | null>;
	all<T = unknown>(): Promise<{ results: T[] }>;
	run(): Promise<{ success?: boolean }>;
}

export interface CallStore {
	ensureReady(): Promise<void>;
	getUsage(month: string): Promise<MonthUsage>;
	addUsage(month: string, minutes: number, estimatedGb: number): Promise<MonthUsage>;
	listMembers(roomName: string): Promise<RoomMember[]>;
	listAllMembers(): Promise<RoomMember[]>;
	getMember(id: string): Promise<RoomMember | null>;
	putMember(member: RoomMember): Promise<void>;
	deleteMember(id: string): Promise<void>;
}

export interface SfuTrackResult {
	location?: string;
	mid?: string;
	trackName?: string;
	sessionId?: string;
	errorCode?: string;
	errorDescription?: string;
}

export interface SfuTracksResponse {
	errorCode?: string;
	errorDescription?: string;
	requiresImmediateRenegotiation?: boolean;
	sessionDescription?: SessionDescription;
	tracks?: SfuTrackResult[];
}

export interface SfuSessionResponse {
	sessionId?: string;
	errorCode?: string;
	errorDescription?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
