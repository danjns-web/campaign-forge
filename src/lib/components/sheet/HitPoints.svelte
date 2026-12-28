<script lang="ts">
	import { computeCharacter, type CharacterDraft } from '#lib/core/character.ts';
	import {
		applyDamage,
		applyDeathSave,
		applyHealing,
		concentrationDc,
		currentHp,
		lifeState,
		resetDeathSaves,
		setHp,
		setTempHp,
		stabilise
	} from '#lib/core/play.ts';
	import { roll } from '#lib/core/dice.ts';
	import Icon from '#lib/components/Icon.svelte';
	import type { SheetActions } from './types.ts';

	let { draft, actions }: { draft: CharacterDraft; actions: SheetActions } = $props();

	let amount = $state<number | null>(null);
	let critical = $state(false);

	const max = $derived(computeCharacter(draft).maxHp);
	const hp = $derived(currentHp(draft));
	const life = $derived(lifeState(draft));
	const ratio = $derived(max ? hp / max : 0);
	const valid = $derived(typeof amount === 'number' && Number.isInteger(amount) && amount >= 0);

	const LIFE_TEXT = {
		up: '',
		dying: 'Down. Roll a death save on each of your turns.',
		stable: 'Stable at 0 HP. Taking damage starts death saves again.',
		dead: 'Dead. Healing has no effect. If magic brings the character back, use Set HP.'
	};

	function apply(next: CharacterDraft, message: string) {
		if (actions.save(next, message)) {
			amount = null;
			critical = false;
		}
	}

	function damage() {
		const n = amount ?? 0;
		const next = applyDamage(draft, n, critical);
		const held = draft.concentration;
		let message = `Took ${n} damage.`;
		if (held && next.concentration) {
			message += ` Concentrating on ${held}: Constitution save, DC ${concentrationDc(n)}.`;
		} else if (held) {
			message += ` Concentration on ${held} ends.`;
		}
		apply(next, message);
	}

	function deathSave() {
		const r = roll('d20', actions.mode());
		const natural = r.kept[0];
		const next = applyDeathSave(draft, natural);
		const after = lifeState(next);
		let note = natural >= 10 ? 'Success.' : natural === 1 ? 'Natural 1: two failures.' : 'Failure.';
		if (after === 'up') note = 'Natural 20: back up with 1 HP.';
		else if (after === 'stable') note = 'Third success: stable.';
		else if (after === 'dead') note += ' That is three failures.';
		if (actions.save(next)) actions.showRoll('Death save', r, note);
	}
</script>

<section class="card" aria-labelledby="hp-title">
	<h2 class="sect" id="hp-title">Hit points</h2>
	{#if !draft.classInfo}
		<p class="small muted">Choose a class with Edit to track hit points.</p>
	{:else}
		<div class="top">
			<p class="now num">
				<span class="visually-hidden">Current hit points</span>
				<strong data-testid="hp-current">{hp}</strong><span class="muted"> / {max}</span>
			</p>
			{#if draft.tempHp > 0}
				<span class="badge badge-gold num">+{draft.tempHp} temporary</span>
			{/if}
		</div>
		<div class="hpbar" class:low={ratio <= 0.25} class:mid={ratio > 0.25 && ratio <= 0.5}>
			<span style={`transform: scaleX(${ratio})`}></span>
		</div>

		{#if life !== 'up'}
			<div class="down" class:dead={life === 'dead'}>
				<p class="small" style="margin:0"><strong>{LIFE_TEXT[life]}</strong></p>
				<div class="saves">
					{#each [['Successes', draft.deathSaves.successes, 'good'], ['Failures', draft.deathSaves.failures, 'bad']] as const as [label, count, tone] (label)}
						<div class="pips" role="img" aria-label={`${label}: ${count} of 3`}>
							<span class="small muted">{label}</span>
							{#each [1, 2, 3] as n (n)}<span class="pip {tone}" class:on={count >= n}></span>{/each}
						</div>
					{/each}
				</div>
				<div class="row">
					{#if life === 'dying'}
						<button class="btn btn-primary btn-sm" onclick={deathSave}>
							<Icon name="d20" size={16} /> Roll death save
						</button>
						<button class="btn btn-sm" onclick={() => apply(stabilise(draft), 'Stable at 0 HP.')}>Mark stable</button>
					{/if}
					<button class="btn btn-sm btn-ghost" onclick={() => apply(resetDeathSaves(draft), 'Death saves cleared.')}>Clear death saves</button>
				</div>
			</div>
		{/if}

		<label for="hp-amount">Amount</label>
		<div class="controls">
			<input
				id="hp-amount"
				class="input num"
				type="number"
				inputmode="numeric"
				min="0"
				max="9999"
				step="1"
				bind:value={amount}
			/>
			<button class="btn btn-sm btn-danger" disabled={!valid || life === 'dead'} onclick={damage}>Damage</button>
			<button class="btn btn-sm heal" disabled={!valid || life === 'dead'} onclick={() => apply(applyHealing(draft, amount ?? 0), `Healed ${amount}.`)}>Heal</button>
			<button class="btn btn-sm" disabled={!valid} onclick={() => apply(setTempHp(draft, amount ?? 0), `Temporary HP set to ${amount}.`)}>Set temp HP</button>
			<button class="btn btn-sm" disabled={!valid} onclick={() => apply(setHp(draft, amount ?? 0), 'Hit points set.')}>Set HP</button>
		</div>
		{#if life === 'dying' || life === 'stable'}
			<label class="check"><input type="checkbox" bind:checked={critical} /> The damage is from a critical hit (two failures)</label>
		{/if}
		<p class="field-hint">Damage uses temporary HP first. Temporary HP does not add up, so setting it replaces the old amount.</p>
	{/if}
</section>

<style>
	.top {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		flex-wrap: wrap;
	}
	.now {
		margin: 0 0 0.4rem;
		font-family: var(--font-display);
		font-size: 1.4rem;
	}
	.now strong {
		font-size: 2.6rem;
		line-height: 1;
	}
	.controls {
		display: grid;
		grid-template-columns: 6rem repeat(4, minmax(0, auto));
		justify-content: start;
		gap: 0.5rem;
	}
	.heal {
		border-color: rgba(143, 181, 115, 0.4);
		color: var(--moss);
	}
	.down {
		margin-top: 0.8rem;
		padding: 0.75rem;
		border: 1px solid var(--crimson-soft);
		border-radius: var(--radius-sm);
		background: rgba(200, 82, 74, 0.08);
		display: grid;
		gap: 0.6rem;
	}
	.down.dead {
		border-color: var(--crimson);
	}
	.saves {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.4rem;
	}
	.pips {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.pip {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 2px solid var(--line-strong);
	}
	.pip.good.on {
		background: var(--moss);
		border-color: var(--moss);
	}
	.pip.bad.on {
		background: var(--crimson);
		border-color: var(--crimson);
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	@media (max-width: 639px) {
		.controls {
			grid-template-columns: 1fr 1fr;
		}
		.controls .input {
			grid-column: 1 / -1;
		}
	}
</style>
