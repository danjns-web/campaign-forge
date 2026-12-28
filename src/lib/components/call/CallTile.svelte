<script lang="ts">
	import type { CallTile } from '#lib/calls/types.ts';

	let { tile }: { tile: CallTile } = $props();
	let videoEl: HTMLVideoElement | undefined = $state();
	let audioEl: HTMLAudioElement | undefined = $state();

	$effect(() => {
		if (videoEl) videoEl.srcObject = tile.stream;
		if (audioEl && tile.cameraOff && !tile.self) {
			audioEl.srcObject = tile.stream;
			void audioEl.play().catch(() => undefined);
		}
	});
</script>

<figure class="tile" class:self={tile.self}>
	{#if tile.stream && !tile.cameraOff}
		<video
			bind:this={videoEl}
			autoplay
			playsinline
			muted={tile.self}
			aria-label={tile.self ? 'Your camera' : `${tile.displayName} camera`}
		></video>
	{:else}
		<div class="placeholder" aria-hidden="true">{tile.displayName.slice(0, 1).toUpperCase()}</div>
	{/if}
	{#if tile.stream && tile.cameraOff && !tile.self}
		<audio
			bind:this={audioEl}
			autoplay
			aria-label={`${tile.displayName} audio`}
		></audio>
	{/if}
	<figcaption>
		<span class="name">{tile.self ? `${tile.displayName} (you)` : tile.displayName}</span>
		{#if tile.muted}<span class="flag">Muted</span>{/if}
		{#if tile.cameraOff}<span class="flag">Camera off</span>{/if}
	</figcaption>
</figure>

<style>
	.tile {
		margin: 0;
		flex: 0 0 132px;
		width: 132px;
		background: var(--panel-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}

	.tile.self {
		border-color: var(--gold-soft);
	}

	video,
	.placeholder {
		display: block;
		width: 132px;
		height: 88px;
		object-fit: cover;
		background: #0d0b10;
	}

	.placeholder {
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-size: 1.6rem;
		color: var(--gold);
	}

	figcaption {
		padding: 0.35rem 0.45rem 0.45rem;
		min-height: 44px;
	}

	.name {
		display: block;
		font-size: 0.78rem;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.flag {
		display: inline-block;
		margin-top: 0.15rem;
		margin-right: 0.3rem;
		font-size: 0.7rem;
		color: var(--muted);
	}
</style>
