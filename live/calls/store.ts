import type { CallStore, D1Like, MonthUsage, RoomMember } from './types.ts';

const readyBindings = new WeakMap<D1Like, Promise<void>>();

function emptyUsage(month: string): MonthUsage {
	return { month, minutes: 0, estimatedGb: 0 };
}

export class MemoryCallStore implements CallStore {
	private usage = new Map<string, MonthUsage>();
	private members = new Map<string, RoomMember>();

	async ensureReady(): Promise<void> {}

	async getUsage(month: string): Promise<MonthUsage> {
		return this.usage.get(month) ?? emptyUsage(month);
	}

	async addUsage(month: string, minutes: number, estimatedGb: number): Promise<MonthUsage> {
		const current = await this.getUsage(month);
		const next = {
			month,
			minutes: current.minutes + minutes,
			estimatedGb: current.estimatedGb + estimatedGb
		};
		this.usage.set(month, next);
		return next;
	}

	async listMembers(roomName: string): Promise<RoomMember[]> {
		return [...this.members.values()].filter((m) => m.roomName === roomName);
	}

	async listAllMembers(): Promise<RoomMember[]> {
		return [...this.members.values()];
	}

	async getMember(id: string): Promise<RoomMember | null> {
		return this.members.get(id) ?? null;
	}

	async putMember(member: RoomMember): Promise<void> {
		this.members.set(member.id, structuredClone(member));
	}

	async deleteMember(id: string): Promise<void> {
		this.members.delete(id);
	}
}

interface UsageRow {
	month: string;
	minutes: number;
	estimated_gb: number;
}

interface MemberRow {
	id: string;
	room_name: string;
	display_name: string;
	token_hash: string;
	publisher_session_id: string | null;
	subscriber_session_id: string | null;
	publications: string;
	subscribed: string;
	publisher_mids: string;
	subscriber_mids: string;
	joined_at: number;
	last_seen: number;
	usage_counted_until: number;
}

export class D1CallStore implements CallStore {
	constructor(private db: D1Like) {}

	async ensureReady(): Promise<void> {
		let pending = readyBindings.get(this.db);
		if (!pending) {
			pending = this.createTables();
			readyBindings.set(this.db, pending);
		}
		return pending;
	}

	private async createTables(): Promise<void> {
		await this.db
			.prepare(
				`CREATE TABLE IF NOT EXISTS call_usage (
					month TEXT PRIMARY KEY,
					minutes REAL NOT NULL,
					estimated_gb REAL NOT NULL
				)`
			)
			.run();
		await this.db
			.prepare(
				`CREATE TABLE IF NOT EXISTS call_members (
					id TEXT PRIMARY KEY,
					room_name TEXT NOT NULL,
					display_name TEXT NOT NULL,
					token_hash TEXT NOT NULL,
					publisher_session_id TEXT,
					subscriber_session_id TEXT,
					publications TEXT NOT NULL,
					subscribed TEXT NOT NULL,
					publisher_mids TEXT NOT NULL,
					subscriber_mids TEXT NOT NULL,
					joined_at INTEGER NOT NULL,
					last_seen INTEGER NOT NULL,
					usage_counted_until INTEGER NOT NULL
				)`
			)
			.run();
	}

	async getUsage(month: string): Promise<MonthUsage> {
		const row = await this.db
			.prepare('SELECT month, minutes, estimated_gb FROM call_usage WHERE month = ?1')
			.bind(month)
			.first<UsageRow>();
		if (!row) return emptyUsage(month);
		return { month: row.month, minutes: row.minutes, estimatedGb: row.estimated_gb };
	}

	async addUsage(month: string, minutes: number, estimatedGb: number): Promise<MonthUsage> {
		const current = await this.getUsage(month);
		const next = {
			month,
			minutes: current.minutes + minutes,
			estimatedGb: current.estimatedGb + estimatedGb
		};
		await this.db
			.prepare(
				`INSERT INTO call_usage (month, minutes, estimated_gb) VALUES (?1, ?2, ?3)
				 ON CONFLICT(month) DO UPDATE SET minutes = ?2, estimated_gb = ?3`
			)
			.bind(month, next.minutes, next.estimatedGb)
			.run();
		return next;
	}

	async listMembers(roomName: string): Promise<RoomMember[]> {
		const { results } = await this.db
			.prepare('SELECT * FROM call_members WHERE room_name = ?1')
			.bind(roomName)
			.all<MemberRow>();
		return (results ?? []).map(rowToMember);
	}

	async listAllMembers(): Promise<RoomMember[]> {
		const { results } = await this.db.prepare('SELECT * FROM call_members').all<MemberRow>();
		return (results ?? []).map(rowToMember);
	}

	async getMember(id: string): Promise<RoomMember | null> {
		const row = await this.db
			.prepare('SELECT * FROM call_members WHERE id = ?1')
			.bind(id)
			.first<MemberRow>();
		return row ? rowToMember(row) : null;
	}

	async putMember(member: RoomMember): Promise<void> {
		await this.db
			.prepare(
				`INSERT OR REPLACE INTO call_members (
					id, room_name, display_name, token_hash,
					publisher_session_id, subscriber_session_id,
					publications, subscribed, publisher_mids, subscriber_mids,
					joined_at, last_seen, usage_counted_until
				) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`
			)
			.bind(
				member.id,
				member.roomName,
				member.displayName,
				member.tokenHash,
				member.publisherSessionId,
				member.subscriberSessionId,
				JSON.stringify(member.publications),
				JSON.stringify(member.subscribed),
				JSON.stringify(member.publisherMids),
				JSON.stringify(member.subscriberMids),
				member.joinedAt,
				member.lastSeen,
				member.usageCountedUntil
			)
			.run();
	}

	async deleteMember(id: string): Promise<void> {
		await this.db.prepare('DELETE FROM call_members WHERE id = ?1').bind(id).run();
	}
}

function rowToMember(row: MemberRow): RoomMember {
	return {
		id: row.id,
		roomName: row.room_name,
		displayName: row.display_name,
		tokenHash: row.token_hash,
		publisherSessionId: row.publisher_session_id,
		subscriberSessionId: row.subscriber_session_id,
		publications: JSON.parse(row.publications) as RoomMember['publications'],
		subscribed: JSON.parse(row.subscribed) as string[],
		publisherMids: JSON.parse(row.publisher_mids) as string[],
		subscriberMids: JSON.parse(row.subscriber_mids) as string[],
		joinedAt: row.joined_at,
		lastSeen: row.last_seen,
		usageCountedUntil: row.usage_counted_until
	};
}
