<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { CallSession, type CallSnapshot } from '#lib/calls/index.ts';
	import CallTile from './CallTile.svelte';

	let {
		compact = false,
		presetRoom = '',
		presetName = ''
	}: {
		compact?: boolean;
		presetRoom?: string;
		presetName?: string;
	} = $props();

	const session = new CallSession();
	let snap = $state<CallSnapshot>(session.snapshot());
	let roomName = $state('');
	let displayName = $state('');

	onMount(() => {
		if (presetRoom) roomName = presetRoom;
		if (presetName) displayName = presetName;
		return session.subscribe((next) => (snap = next));
	});
	onDestroy(() => {
		void session.destroy();
	});

	const audioDevices = $derived(snap.devices.filter((device) => device.kind === 'audioinput'));
	const videoDevices = $derived(snap.devices.filter((device) => device.kind === 'videoinput'));

	async function onJoin(event: Event) {
		event.preventDefault();
		await session.join(roomName.trim(), displayName.trim());
	}
</script>

<section class="call-panel" class:compact aria-label="Call">
	{#if snap.rejoinAvailable}
		<div class="call-prompt" role="status">
			<p class="prompt-message">{snap.notice}</p>
			<button class="btn btn-primary prompt-button" type="button" onclick={() => session.rejoin()}>
				Rejoin
			</button>
		</div>
	{:else if !snap.joined}
		<form class="join" onsubmit={onJoin}>
			{#if presetRoom}
				<p class="hint">This call uses the live room you are in.</p>
			{:else}
				<label for="call-room">Room name</label>
				<input
					id="call-room"
					class="input"
					type="text"
					autocomplete="off"
					bind:value={roomName}
					required
					maxlength="63"
				/>
			{/if}
			<label for="call-name">Display name</label>
			<input
				id="call-name"
				class="input"
				type="text"
				autocomplete="nickname"
				bind:value={displayName}
				required
				maxlength="39"
			/>
			<p class="hint">Camera and microphone are asked for only after you join.</p>
			<button class="btn btn-primary" type="submit" disabled={snap.joining}>
				{snap.joining ? 'Joining' : 'Join call'}
			</button>
		</form>
	{:else}
		<div class="toolbar">
			<button class="btn" type="button" onclick={() => session.setMuted(!snap.muted)}>
				{snap.muted ? 'Unmute' : 'Mute'}
			</button>
			<button
				class="btn"
				type="button"
				disabled={snap.audioOnly}
				onclick={() => session.setCameraOff(!snap.cameraOff)}
			>
				{snap.cameraOff ? 'Camera on' : 'Camera off'}
			</button>
			<button class="btn btn-danger" type="button" onclick={() => session.leave()}>Leave</button>
		</div>

		{#if audioDevices.length > 0 || videoDevices.length > 0}
			<div class="devices">
				{#if audioDevices.length > 0}
					<label for="call-mic">Microphone</label>
					<select
						id="call-mic"
						value={snap.audioDeviceId}
						onchange={(event) =>
							session.switchDevice('audioinput', (event.currentTarget as HTMLSelectElement).value)}
					>
						<option value="">Default microphone</option>
						{#each audioDevices as device (device.deviceId)}
							<option value={device.deviceId}>{device.label}</option>
						{/each}
					</select>
				{/if}
				{#if videoDevices.length > 0 && !snap.audioOnly}
					<label for="call-cam">Camera</label>
					<select
						id="call-cam"
						value={snap.videoDeviceId}
						onchange={(event) =>
							session.switchDevice('videoinput', (event.currentTarget as HTMLSelectElement).value)}
					>
						<option value="">Default camera</option>
						{#each videoDevices as device (device.deviceId)}
							<option value={device.deviceId}>{device.label}</option>
						{/each}
					</select>
				{/if}
			</div>
		{/if}

		{#if snap.prompt}
			<div class="call-prompt" role="status">
				<p class="prompt-message">{snap.prompt.message}</p>
				<p class="countdown" aria-live="polite">{snap.prompt.countdownSeconds} seconds</p>
				<button
					class="btn btn-primary prompt-button"
					type="button"
					onclick={() =>
						snap.prompt?.kind === 'idle' ? session.confirmPresent() : session.keepGoing()}
				>
					{snap.prompt.primaryLabel}
				</button>
			</div>
		{/if}

		<div class="strip" role="list">
			{#each snap.tiles as tile (tile.id)}
				<div role="listitem">
					<CallTile {tile} />
				</div>
			{/each}
		</div>
	{/if}

	{#if snap.notice && !snap.rejoinAvailable}
		<p class="notice" role="status">{snap.notice}</p>
	{/if}
	{#if snap.error}
		<p class="error" role="alert">{snap.error}</p>
	{/if}
</section>

<style>
	.call-panel {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		max-width: 100%;
	}

	.join {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.hint,
	.notice,
	.error {
		margin: 0.4rem 0 0;
		font-size: 0.9rem;
	}

	.call-prompt {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.85rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		background: var(--panel-2);
		font-size: 1.1rem;
	}

	.prompt-message,
	.countdown {
		margin: 0;
		line-height: 1.4;
	}

	.countdown {
		font-size: 1rem;
		color: var(--muted);
	}

	.prompt-button {
		min-height: 44px;
		font-size: 1rem;
	}

	.hint,
	.notice {
		color: var(--muted);
	}

	.error {
		color: #e58a82;
	}

	.toolbar,
	.devices {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}

	.devices {
		flex-direction: column;
		align-items: stretch;
	}

	.strip {
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		max-height: 168px;
		padding-bottom: 0.25rem;
	}

	.call-panel.compact .strip {
		max-height: 148px;
	}

	@media (max-width: 390px) {
		.strip {
			max-height: 156px;
		}
	}
</style>
