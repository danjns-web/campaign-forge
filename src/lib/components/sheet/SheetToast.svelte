<script lang="ts">
	// The latest roll, message or save error, pinned where it can be seen from
	// any part of the sheet.
	import type { RollResult } from '#lib/core/dice.ts';
	import Icon from '#lib/components/Icon.svelte';

	export interface Toast {
		label: string;
		roll?: RollResult;
		note?: string;
	}

	let {
		toast,
		error,
		onclose
	}: { toast: Toast | null; error: string; onclose: () => void } = $props();
</script>

<div class="dock">
	<div role="alert">
		{#if error}<div class="toast bad"><p class="body">{error}</p>{@render close()}</div>{/if}
	</div>
	<div role="status">
		{#if toast && !error}
			<div class="toast">
				{#if toast.roll}<div class="ring num" data-testid="roll-total">{toast.roll.total}</div>{/if}
				<div class="body">
					<strong>{toast.label}</strong>
					{#if toast.roll}
						{@const r = toast.roll}
						<p class="small muted num">
							{r.notation}{r.mode === 'normal' ? '' : `, ${r.mode}`}{r.rolls.length ? `, rolled ${r.rolls.join(', ')}` : ''}{r.mode === 'normal' ? '' : `, kept ${r.kept.join(', ')}`}
						</p>
					{/if}
					{#if toast.note}<p class="small">{toast.note}</p>{/if}
				</div>
				{@render close()}
			</div>
		{/if}
	</div>
</div>

{#snippet close()}
	<button class="btn btn-sm btn-icon btn-ghost" aria-label="Dismiss message" onclick={onclose}><Icon name="x" size={16} /></button>
{/snippet}

<style>
	.dock {
		position: fixed;
		right: 1rem;
		bottom: 1rem;
		z-index: 25;
		width: min(24rem, calc(100vw - 2rem));
		pointer-events: none;
	}
	.toast {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 0.8rem;
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--gold);
		border-radius: var(--radius);
		background: var(--panel-3);
		box-shadow: 0 10px 34px rgba(0, 0, 0, 0.55);
	}
	.toast.bad {
		border-color: var(--crimson);
	}
	.body {
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow-wrap: anywhere;
	}
	.body p {
		margin: 0.1rem 0 0;
	}
	.ring {
		flex: 0 0 56px;
		height: 56px;
		border-radius: 50%;
		border: 2px solid var(--gold-soft);
		background: var(--panel-2);
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-size: 1.7rem;
		font-weight: 700;
		color: var(--gold-bright);
	}
	/* clear the two-row tab bar on phones */
	@media (max-width: 640px) {
		.dock {
			left: 0.6rem;
			right: 0.6rem;
			bottom: calc(7.2rem + env(safe-area-inset-bottom));
			width: auto;
		}
	}
</style>
