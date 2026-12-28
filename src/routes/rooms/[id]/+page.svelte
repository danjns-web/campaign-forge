<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import {
		loadDmKey,
		loadOrCreatePlayerKey,
		roomsSocketUrl,
		sendRoomMessage
	} from '#lib/rooms/client.ts';
	import { callDisplayName, callRoomName, snapshotFromBattleMap } from '#lib/rooms/map.ts';
	import type { RoomMapSnapshot, RoomMember, RoomRole, RoomToken } from '#lib/rooms/protocol.ts';
	import { listMaps } from '#lib/stores/vtt.svelte.ts';
	import CallPanel from '#lib/components/call/CallPanel.svelte';

	type ViewState = 'connecting' | 'naming' | 'waiting' | 'rejected' | 'ready' | 'error';

	const roomId = $derived(page.params.id ?? '');

	let socket: WebSocket | null = null;
	let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	let closed = false;

	let view = $state<ViewState>('connecting');
	let displayName = $state('');
	let error = $state('');
	let statusText = $state('Connecting to the room…');
	let role = $state<RoomRole | null>(null);
	let playerId = $state('');
	let members = $state<RoomMember[]>([]);
	let assignments = $state<Record<string, string>>({});
	let map = $state<RoomMapSnapshot | null>(null);
	let selectedTokenId = $state<string | null>(null);
	let pointerMode = $state(false);
	let pointers = $state<Array<{ playerId: string; displayName: string; x: number; y: number }>>([]);
	let newTokenName = $state('Hero');
	let joinLink = $state('');
	let fogMode = $state(false);
	let selectedMapId = $state('');
	const savedMaps = $derived(listMaps());

	const pending = $derived(members.filter((member) => member.role === 'player' && member.status === 'pending'));
	const approvedPlayers = $derived(
		members.filter((member) => member.role === 'player' && member.status === 'approved')
	);
	const selectedToken = $derived(map?.tokens.find((token) => token.id === selectedTokenId) ?? null);

	onMount(() => {
		joinLink = `${location.origin}/rooms/${roomId}`;
		const savedName = localStorage.getItem(`campaign-forge:rooms:name:${roomId}`);
		if (savedName) displayName = savedName;
		if (loadDmKey(roomId) && !displayName) displayName = 'DM';
		if (displayName.trim()) connect();
		else view = 'naming';
	});

	onDestroy(() => {
		closed = true;
		if (reconnectTimer) clearTimeout(reconnectTimer);
		socket?.close();
	});

	function connect() {
		if (!roomId || !displayName.trim()) {
			view = 'naming';
			return;
		}
		localStorage.setItem(`campaign-forge:rooms:name:${roomId}`, displayName.trim());
		view = 'connecting';
		statusText = 'Connecting to the room…';
		error = '';
		socket?.close();
		const next = new WebSocket(roomsSocketUrl(roomId));
		socket = next;
		next.addEventListener('open', () => {
			sendRoomMessage(next, {
				type: 'join',
				playerKey: loadOrCreatePlayerKey(roomId),
				displayName: displayName.trim(),
				dmKey: loadDmKey(roomId) ?? undefined
			});
		});
		next.addEventListener('message', (event) => {
			handleMessage(String(event.data));
		});
		next.addEventListener('close', () => {
			if (closed) return;
			statusText = 'Connection lost. Rejoining…';
			reconnectTimer = setTimeout(connect, 800);
		});
		next.addEventListener('error', () => {
			error = 'Could not reach the rooms service.';
		});
	}

	function handleMessage(raw: string) {
		let message: Record<string, unknown>;
		try {
			message = JSON.parse(raw) as Record<string, unknown>;
		} catch {
			return;
		}
		if (message.type === 'welcome') {
			role = message.role === 'dm' ? 'dm' : 'player';
			playerId = String(message.playerId ?? '');
			if (message.status === 'pending') {
				view = 'waiting';
				statusText = 'Waiting for the DM to approve you.';
			} else if (message.status === 'rejected') {
				view = 'rejected';
			}
			return;
		}
		if (message.type === 'waiting') {
			view = 'waiting';
			statusText = 'Waiting for the DM to approve you.';
			return;
		}
		if (message.type === 'rejected') {
			view = 'rejected';
			statusText = 'The DM did not admit you to this room.';
			return;
		}
		if (message.type === 'view') {
			role = message.role === 'dm' ? 'dm' : 'player';
			playerId = String(message.playerId ?? playerId);
			members = Array.isArray(message.members) ? (message.members as RoomMember[]) : [];
			assignments = (message.assignments as Record<string, string>) ?? {};
			map = message.map as RoomMapSnapshot;
			view = 'ready';
			statusText = role === 'dm' ? 'You are the DM.' : 'You are in the room.';
			return;
		}
		if (message.type === 'pointer') {
			const next = {
				playerId: String(message.playerId ?? ''),
				displayName: String(message.displayName ?? 'Someone'),
				x: Number(message.x),
				y: Number(message.y)
			};
			pointers = [...pointers.filter((item) => item.playerId !== next.playerId), next];
			return;
		}
		if (message.type === 'error') {
			error = String(message.message ?? 'The room rejected that action.');
		}
	}

	function submitName() {
		if (!displayName.trim()) {
			error = 'Enter a display name.';
			return;
		}
		connect();
	}

	function approve(id: string) {
		if (socket) sendRoomMessage(socket, { type: 'approve', playerId: id });
	}

	function reject(id: string) {
		if (socket) sendRoomMessage(socket, { type: 'reject', playerId: id });
	}

	function onCell(x: number, y: number) {
		if (!socket || !map) return;
		if (pointerMode) {
			sendRoomMessage(socket, { type: 'pointer', x, y });
			return;
		}
		if (role === 'dm' && fogMode) {
			const key = `${x},${y}`;
			const fog = map.fog.includes(key) ? map.fog.filter((cell) => cell !== key) : [...map.fog, key];
			sendRoomMessage(socket, { type: 'snapshot', map: { ...map, fog } });
			return;
		}
		const occupant = map.tokens.find((token) => token.x === x && token.y === y);
		if (occupant) {
			selectedTokenId = occupant.id;
			return;
		}
		if (selectedToken) {
			sendRoomMessage(socket, { type: 'move', tokenId: selectedToken.id, x, y });
		}
	}

	function addToken() {
		if (!socket || !map || role !== 'dm') return;
		const name = newTokenName.trim() || 'Token';
		const token: RoomToken = {
			id: crypto.randomUUID(),
			name,
			x: 0,
			y: 0
		};
		sendRoomMessage(socket, {
			type: 'snapshot',
			map: { ...map, tokens: [...map.tokens, token] }
		});
	}

	function assignSelected(ownerId: string) {
		if (!socket || !selectedToken || role !== 'dm') return;
		sendRoomMessage(socket, {
			type: 'assign',
			tokenId: selectedToken.id,
			playerId: ownerId || null
		});
	}

	function loadSavedMap() {
		if (!socket || role !== 'dm' || !selectedMapId) return;
		const saved = savedMaps.find((item) => item.id === selectedMapId);
		if (!saved) {
			error = 'That saved map is no longer on this device.';
			return;
		}
		sendRoomMessage(socket, { type: 'snapshot', map: snapshotFromBattleMap(saved) });
		statusText = `Loaded ${saved.name} onto the shared board.`;
	}

	function fogged(x: number, y: number): boolean {
		return !!map?.fog.includes(`${x},${y}`);
	}

	function pointerAt(x: number, y: number) {
		return pointers.filter((item) => item.x === x && item.y === y);
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(joinLink);
			statusText = 'Join link copied.';
		} catch {
			statusText = 'Copy the join link from the box.';
		}
	}
</script>

<svelte:head>
	<title>Room {roomId} · Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Room {roomId}</h1>
		<p class="sub">{statusText}</p>
	</div>
</div>

{#if view === 'naming'}
	<div class="card">
		<h2 class="card-title">Join this room</h2>
		<label for="display-name">Display name</label>
		<input id="display-name" class="input" bind:value={displayName} data-testid="display-name" />
		<div class="actions">
			<button class="btn btn-primary" type="button" onclick={submitName} data-testid="enter-room">
				Enter room
			</button>
		</div>
	</div>
{:else if view === 'connecting'}
	<div class="card"><p>Connecting to the room…</p></div>
{:else if view === 'waiting'}
	<div class="card" data-testid="waiting-state">
		<h2 class="card-title">Waiting for approval</h2>
		<p>The DM needs to approve {displayName} before you can see the board.</p>
	</div>
{:else if view === 'rejected'}
	<div class="card" data-testid="rejected-state">
		<h2 class="card-title">Not admitted</h2>
		<p>The DM rejected this join request.</p>
	</div>
{:else if view === 'ready' && map}
	{#if role === 'dm'}
		<div class="card">
			<h2 class="card-title">Join link</h2>
			<label for="join-link">Share this link with players</label>
			<input id="join-link" class="input" readonly value={joinLink} data-testid="join-link" />
			<div class="actions">
				<button class="btn" type="button" onclick={copyLink}>Copy join link</button>
			</div>
		</div>

		<div class="card" data-testid="approval-list">
			<h2 class="card-title">Players waiting</h2>
			{#if pending.length === 0}
				<p class="muted">No players are waiting.</p>
			{:else}
				<ul class="people">
					{#each pending as person (person.playerId)}
						<li>
							<span>{person.displayName}</span>
							<div class="actions">
								<button
									class="btn btn-primary"
									type="button"
									onclick={() => approve(person.playerId)}
									data-testid="approve-player"
								>
									Approve
								</button>
								<button class="btn btn-danger" type="button" onclick={() => reject(person.playerId)}>
									Reject
								</button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>

		<div class="card">
			<h2 class="card-title">Tokens</h2>
			<label for="token-name">New token name</label>
			<input id="token-name" class="input" bind:value={newTokenName} data-testid="token-name" />
			<div class="actions">
				<button class="btn" type="button" onclick={addToken} data-testid="add-token">Add token</button>
			</div>
			{#if savedMaps.length > 0}
				<label for="saved-map">Load a saved battle map</label>
				<select id="saved-map" class="input" bind:value={selectedMapId} data-testid="saved-map">
					<option value="">Choose a map from this device</option>
					{#each savedMaps as saved (saved.id)}
						<option value={saved.id}>{saved.name} ({saved.width}×{saved.height})</option>
					{/each}
				</select>
				<div class="actions">
					<button class="btn" type="button" onclick={loadSavedMap} disabled={!selectedMapId} data-testid="load-map">
						Load map
					</button>
				</div>
			{/if}
			{#if selectedToken}
				<label for="assign-player">Assign {selectedToken.name}</label>
				<select
					id="assign-player"
					value={assignments[selectedToken.id] ?? ''}
					onchange={(event) => assignSelected((event.currentTarget as HTMLSelectElement).value)}
					data-testid="assign-player"
				>
					<option value="">Unassigned</option>
					{#each approvedPlayers as person (person.playerId)}
						<option value={person.playerId}>{person.displayName}</option>
					{/each}
				</select>
			{/if}
		</div>
	{/if}

	<div class="card">
		<div class="board-head">
			<h2 class="card-title">Shared board</h2>
			<div class="actions">
				{#if role === 'dm'}
					<button
						class="btn"
						type="button"
						aria-pressed={fogMode}
						onclick={() => {
							fogMode = !fogMode;
							if (fogMode) pointerMode = false;
						}}
						data-testid="fog-mode"
					>
						{fogMode ? 'Fog on' : 'Fog'}
					</button>
				{/if}
				<button
					class="btn"
					type="button"
					aria-pressed={pointerMode}
					onclick={() => {
						pointerMode = !pointerMode;
						if (pointerMode) fogMode = false;
					}}
					data-testid="pointer-mode"
				>
					{pointerMode ? 'Pointing' : 'Point'}
				</button>
			</div>
		</div>
		<p class="muted small">
			{#if map.name}{map.name}: {/if}{map.width} by {map.height} squares. Select a token you own, then
			tap a square to move it. The DM can load a saved battle map and paint fog.
		</p>
		<div
			class="board"
			style={`--cols:${map.width}; --rows:${map.height}`}
			data-testid="room-board"
		>
			{#each Array.from({ length: map.height }, (_, y) => y) as y (y)}
				{#each Array.from({ length: map.width }, (_, x) => x) as x (x)}
					{@const token = map.tokens.find((item) => item.x === x && item.y === y)}
					<button
						class="cell"
						class:fog={fogged(x, y)}
						class:selected={token && token.id === selectedTokenId}
						type="button"
						onclick={() => onCell(x, y)}
						data-testid={`cell-${x}-${y}`}
						aria-label={token ? `${token.name} at ${x}, ${y}` : `Square ${x}, ${y}`}
					>
						{#if token}
							<span class="token" data-testid={`token-${token.id}`}>{token.name}</span>
						{/if}
						{#each pointerAt(x, y) as mark (mark.playerId)}
							<span class="pointer">{mark.displayName}</span>
						{/each}
					</button>
				{/each}
			{/each}
		</div>
	</div>

	<div class="card">
		<h2 class="card-title">Call</h2>
		<p class="muted small">Video is not enabled yet. The map room works without it.</p>
		<CallPanel compact presetRoom={callRoomName(roomId)} presetName={callDisplayName(displayName)} />
	</div>
{/if}

{#if error}
	<p class="small" role="alert" style="color:#e58a82" data-testid="room-error">{error}</p>
{/if}

<style>
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		margin-top: 0.8rem;
	}

	.people {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.people li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.45rem 0;
		border-top: 1px solid var(--line);
	}

	.board-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}

	.board {
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(44px, 1fr));
		gap: 2px;
		margin-top: 0.8rem;
		overflow-x: auto;
		max-width: 100%;
	}

	.cell {
		min-width: 44px;
		min-height: 44px;
		padding: 0.15rem;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--panel-2);
		color: var(--text);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.1rem;
	}

	.cell.fog {
		background: #0c0a10;
		color: var(--faint);
	}

	.cell.selected {
		border-color: var(--gold);
	}

	.token {
		width: 36px;
		height: 36px;
		border-radius: 50%;
		background: #3d5a40;
		color: #f1ead9;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 0.62rem;
		font-weight: 700;
		line-height: 1.1;
		text-align: center;
		overflow: hidden;
		padding: 0.15rem;
	}

	.pointer {
		font-size: 0.62rem;
		color: var(--gold-bright);
	}

	@media (max-width: 390px) {
		.board {
			grid-template-columns: repeat(var(--cols), 44px);
		}
	}
</style>
