<script lang="ts">
	import { goto } from '$app/navigation';
	import { createRoom } from '#lib/rooms/client.ts';

	let roomCode = $state('');
	let busy = $state(false);
	let error = $state('');

	async function hostRoom() {
		busy = true;
		error = '';
		try {
			const room = await createRoom();
			await goto(`/rooms/${room.roomId}`);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not create a room.';
		} finally {
			busy = false;
		}
	}

	async function joinRoom() {
		const id = roomCode.trim();
		if (!id) {
			error = 'Enter the room code from the join link.';
			return;
		}
		error = '';
		await goto(`/rooms/${encodeURIComponent(id)}`);
	}
</script>

<svelte:head>
	<title>Live rooms · Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Live rooms</h1>
		<p class="sub">Create a room as DM, or join with a code. Players wait until the DM approves them.</p>
	</div>
</div>

<div class="card">
	<h2 class="card-title">Host a room</h2>
	<p class="muted">You will get a join link to share. Keep this browser: it stores the DM key.</p>
	<button class="btn btn-primary" type="button" onclick={hostRoom} disabled={busy} data-testid="create-room">
		{busy ? 'Creating room…' : 'Create a room'}
	</button>
</div>

<div class="card">
	<h2 class="card-title">Join a room</h2>
	<label for="room-code">Room code</label>
	<input
		id="room-code"
		class="input"
		bind:value={roomCode}
		autocomplete="off"
		spellcheck="false"
		data-testid="room-code"
	/>
	<div class="row" style="margin-top:0.8rem">
		<button class="btn" type="button" onclick={joinRoom} data-testid="join-room">Join room</button>
	</div>
</div>

{#if error}
	<p class="small" role="alert" style="color:#e58a82">{error}</p>
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
</style>
