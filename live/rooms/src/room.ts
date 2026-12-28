import { DurableObject } from 'cloudflare:workers';
import {
	applyAssign,
	applyMove,
	applySnapshot,
	assignmentsForRole,
	emptyRoomState,
	fogSafeView,
	normaliseSnapshot,
	parseClientMessage,
	type MemberStatus,
	type RoomMember,
	type RoomRole,
	type RoomState
} from '../../../src/lib/rooms/protocol.ts';

interface SocketAttachment {
	playerId: string;
	playerKey: string;
}

interface MemberRow extends Record<string, SqlStorageValue> {
	player_id: string;
	player_key: string;
	display_name: string;
	role: RoomRole;
	status: MemberStatus;
}

export class Room extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS meta (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL
			);
			CREATE TABLE IF NOT EXISTS members (
				player_id TEXT PRIMARY KEY,
				player_key TEXT NOT NULL UNIQUE,
				display_name TEXT NOT NULL,
				role TEXT NOT NULL,
				status TEXT NOT NULL
			);
		`);
	}

	async create(dmKey: string): Promise<void> {
		this.putMeta('dmKey', dmKey);
		this.putMeta('state', JSON.stringify(emptyRoomState()));
	}

	async fetch(request: Request): Promise<Response> {
		if (request.headers.get('Upgrade') !== 'websocket') {
			return new Response('Expected a WebSocket upgrade', { status: 426 });
		}
		if (!this.getMeta('dmKey')) {
			return new Response('Room not found', { status: 404 });
		}
		const pair = new WebSocketPair();
		const client = pair[0];
		const server = pair[1];
		this.ctx.acceptWebSocket(server);
		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		if (typeof message !== 'string') {
			this.send(ws, { type: 'error', message: 'Send JSON text messages.' });
			return;
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(message);
		} catch {
			this.send(ws, { type: 'error', message: 'Message was not valid JSON.' });
			return;
		}
		const clientMessage = parseClientMessage(parsed);
		if (!clientMessage) {
			this.send(ws, { type: 'error', message: 'That room message is not valid.' });
			return;
		}

		if (clientMessage.type === 'join') {
			this.handleJoin(ws, clientMessage.playerKey, clientMessage.displayName, clientMessage.dmKey);
			return;
		}

		const member = this.memberForSocket(ws);
		if (!member) {
			this.send(ws, { type: 'error', message: 'Join the room first.' });
			return;
		}

		if (clientMessage.type === 'approve' || clientMessage.type === 'reject') {
			if (member.role !== 'dm' || member.status !== 'approved') {
				this.send(ws, { type: 'error', message: 'Only the DM can approve or reject players.' });
				return;
			}
			this.setMemberStatus(clientMessage.playerId, clientMessage.type === 'approve' ? 'approved' : 'rejected');
			this.broadcastState();
			return;
		}

		if (member.status !== 'approved') {
			this.send(ws, { type: 'error', message: 'Wait for the DM to approve you.' });
			return;
		}

		if (clientMessage.type === 'pointer') {
			this.broadcast({
				type: 'pointer',
				playerId: member.playerId,
				displayName: member.displayName,
				x: clientMessage.x,
				y: clientMessage.y
			});
			return;
		}

		const state = this.loadState();
		const result =
			clientMessage.type === 'move'
				? applyMove(state, member, clientMessage)
				: clientMessage.type === 'assign'
					? applyAssign(state, member, clientMessage)
					: applySnapshot(state, member, clientMessage);
		if (!result.ok) {
			this.send(ws, { type: 'error', message: result.error });
			return;
		}
		this.saveState(result.state);
		this.broadcastState();
	}

	async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
		if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
			ws.close(code, reason);
		} else {
			ws.close();
		}
	}

	private handleJoin(ws: WebSocket, playerKey: string, displayName: string, dmKey?: string): void {
		const storedDmKey = this.getMeta('dmKey');
		const existing = this.memberByKey(playerKey);
		let member: RoomMember;

		if (existing) {
			member = {
				playerId: existing.player_id,
				displayName: displayName || existing.display_name,
				role: existing.role,
				status: existing.status
			};
			if (displayName && displayName !== existing.display_name) {
				this.ctx.storage.sql.exec('UPDATE members SET display_name = ? WHERE player_id = ?', displayName, existing.player_id);
				member.displayName = displayName;
			}
		} else if (dmKey && storedDmKey && dmKey === storedDmKey) {
			member = {
				playerId: crypto.randomUUID(),
				displayName,
				role: 'dm',
				status: 'approved'
			};
			this.insertMember(member, playerKey);
		} else {
			member = {
				playerId: crypto.randomUUID(),
				displayName,
				role: 'player',
				status: 'pending'
			};
			this.insertMember(member, playerKey);
		}

		const attachment: SocketAttachment = { playerId: member.playerId, playerKey };
		ws.serializeAttachment(attachment);
		this.send(ws, {
			type: 'welcome',
			playerId: member.playerId,
			role: member.role,
			status: member.status,
			displayName: member.displayName
		});
		this.broadcastState();
	}

	private broadcastState(): void {
		const members = this.listMembers();
		const state = this.loadState();
		for (const ws of this.ctx.getWebSockets()) {
			const member = this.memberForSocket(ws);
			if (!member) continue;
			if (member.status === 'rejected') {
				this.send(ws, { type: 'rejected' });
				continue;
			}
			if (member.status === 'pending') {
				this.send(ws, {
					type: 'waiting',
					displayName: member.displayName,
					pending: members.filter((item) => item.status === 'pending')
				});
				continue;
			}
			this.send(ws, {
				type: 'view',
				role: member.role,
				playerId: member.playerId,
				members,
				assignments: assignmentsForRole(state, member.role),
				map: fogSafeView(state.map, member.role)
			});
		}
	}

	private broadcast(payload: unknown): void {
		for (const ws of this.ctx.getWebSockets()) {
			const member = this.memberForSocket(ws);
			if (member?.status === 'approved') this.send(ws, payload);
		}
	}

	private memberForSocket(ws: WebSocket): RoomMember | null {
		const attachment = ws.deserializeAttachment() as SocketAttachment | null;
		if (!attachment?.playerId) return null;
		const row = this.memberById(attachment.playerId);
		if (!row) return null;
		return {
			playerId: row.player_id,
			displayName: row.display_name,
			role: row.role,
			status: row.status
		};
	}

	private listMembers(): RoomMember[] {
		return this.ctx.storage.sql
			.exec<MemberRow>('SELECT player_id, player_key, display_name, role, status FROM members')
			.toArray()
			.map((row) => ({
				playerId: row.player_id,
				displayName: row.display_name,
				role: row.role,
				status: row.status
			}));
	}

	private memberByKey(playerKey: string): MemberRow | null {
		const rows = this.ctx.storage.sql
			.exec<MemberRow>(
				'SELECT player_id, player_key, display_name, role, status FROM members WHERE player_key = ?',
				playerKey
			)
			.toArray();
		return rows[0] ?? null;
	}

	private memberById(playerId: string): MemberRow | null {
		const rows = this.ctx.storage.sql
			.exec<MemberRow>(
				'SELECT player_id, player_key, display_name, role, status FROM members WHERE player_id = ?',
				playerId
			)
			.toArray();
		return rows[0] ?? null;
	}

	private insertMember(member: RoomMember, playerKey: string): void {
		this.ctx.storage.sql.exec(
			'INSERT INTO members (player_id, player_key, display_name, role, status) VALUES (?, ?, ?, ?, ?)',
			member.playerId,
			playerKey,
			member.displayName,
			member.role,
			member.status
		);
	}

	private setMemberStatus(playerId: string, status: MemberStatus): void {
		this.ctx.storage.sql.exec(
			"UPDATE members SET status = ? WHERE player_id = ? AND role = 'player'",
			status,
			playerId
		);
	}

	private loadState(): RoomState {
		const raw = this.getMeta('state');
		if (!raw) return emptyRoomState();
		try {
			const parsed = JSON.parse(raw) as { map?: unknown; assignments?: Record<string, string> };
			const map = normaliseSnapshot(parsed.map) ?? emptyRoomState().map;
			return { map, assignments: parsed.assignments ?? {} };
		} catch {
			return emptyRoomState();
		}
	}

	private saveState(state: RoomState): void {
		this.putMeta('state', JSON.stringify(state));
	}

	private getMeta(key: string): string | null {
		const rows = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM meta WHERE key = ?', key).toArray();
		return rows[0]?.value ?? null;
	}

	private putMeta(key: string, value: string): void {
		this.ctx.storage.sql.exec('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
	}

	private send(ws: WebSocket, payload: unknown): void {
		try {
			ws.send(JSON.stringify(payload));
		} catch {
			// The socket may already be closing.
		}
	}
}
