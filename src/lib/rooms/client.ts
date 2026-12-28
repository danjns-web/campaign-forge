import { roomsWorkerOrigin } from './origin.ts';
import type { ClientMessage } from './protocol.ts';

const PLAYER_KEY_PREFIX = 'campaign-forge:rooms:player:';
const DM_KEY_PREFIX = 'campaign-forge:rooms:dm:';

export function roomsHttpOrigin(): string {
	if (typeof location === 'undefined') return 'https://campaign-forge-rooms.danjns.workers.dev';
	return roomsWorkerOrigin(location.hostname, location.protocol);
}

export function roomsSocketUrl(roomId: string): string {
	const origin = roomsHttpOrigin().replace(/^http/, 'ws');
	return `${origin}/rooms/${encodeURIComponent(roomId)}/ws`;
}

export function playerStorageKey(roomId: string): string {
	return `${PLAYER_KEY_PREFIX}${roomId}`;
}

export function dmStorageKey(roomId: string): string {
	return `${DM_KEY_PREFIX}${roomId}`;
}

export function loadOrCreatePlayerKey(roomId: string): string {
	const key = playerStorageKey(roomId);
	const existing = localStorage.getItem(key);
	if (existing) return existing;
	const created = crypto.randomUUID();
	localStorage.setItem(key, created);
	return created;
}

export function loadDmKey(roomId: string): string | null {
	return localStorage.getItem(dmStorageKey(roomId));
}

export function saveDmKey(roomId: string, dmKey: string): void {
	localStorage.setItem(dmStorageKey(roomId), dmKey);
}

export async function createRoom(): Promise<{ roomId: string; dmKey: string }> {
	const response = await fetch(`${roomsHttpOrigin()}/rooms`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' }
	});
	if (!response.ok) {
		throw new Error('Could not create a room. Check that the rooms service is running.');
	}
	const body = (await response.json()) as { roomId?: string; dmKey?: string };
	if (!body.roomId || !body.dmKey) throw new Error('The rooms service returned an incomplete reply.');
	saveDmKey(body.roomId, body.dmKey);
	return { roomId: body.roomId, dmKey: body.dmKey };
}

export function sendRoomMessage(socket: WebSocket, message: ClientMessage): void {
	if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}
