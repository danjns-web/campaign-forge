<script lang="ts">
	import { computeCharacter, type CharacterDraft } from '#lib/core/character.ts';
	import { slotsAtLevel, type ClassTable } from '#lib/core/class-tables.ts';
	import {
		canSpendHitDie,
		finishLongRest,
		finishShortRest,
		hitDiceLeft,
		hitDiceRegained,
		lifeState,
		spendHitDie
	} from '#lib/core/play.ts';
	import { roll } from '#lib/core/dice.ts';
	import { signed } from '#lib/core/attacks.ts';
	import Icon from '#lib/components/Icon.svelte';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		table,
		actions
	}: { draft: CharacterDraft; table: ClassTable | null; actions: SheetActions } = $props();

	let open = $state<'short' | 'long' | null>(null);

	const con = $derived(computeCharacter(draft).modifiers.con);
	const sides = $derived(draft.classInfo?.hitDiceSides ?? 0);
	const left = $derived(hitDiceLeft(draft));
	const life = $derived(lifeState(draft));
	const regained = $derived(hitDiceRegained(draft));

	function spend() {
		const r = roll(con ? `d${sides}${signed(con)}` : `d${sides}`);
		const healed = Math.max(0, r.total);
		if (actions.save(spendHitDie(draft, r.kept[0]))) {
			actions.showRoll('Hit die', { ...r, total: healed }, `Regain up to ${healed} HP.`);
		}
	}

	function finish(next: CharacterDraft, message: string) {
		if (actions.save(next, message)) open = null;
	}
</script>

<section class="card" aria-labelledby="rest-title">
	<h2 class="sect" id="rest-title">Rests</h2>
	{#if draft.classInfo}
		<p style="margin-top:0">
			<strong>Hit dice:</strong>
			<span class="num" data-testid="hit-dice">{left} of {draft.level}</span>
			<span class="muted num">(d{sides}) left</span>
		</p>
	{/if}
	<div class="row">
		<button class="btn btn-sm" aria-expanded={open === 'short'} onclick={() => (open = open === 'short' ? null : 'short')}>Short rest</button>
		<button class="btn btn-sm" aria-expanded={open === 'long'} onclick={() => (open = open === 'long' ? null : 'long')}>
			<Icon name="moon" size={15} /> Long rest
		</button>
	</div>

	{#if open === 'short'}
		<div class="panel-in">
			<p class="small">
				Spend as many hit dice as you like. Each one heals d{sides || '?'}
				{signed(con)} (Constitution).
				{#if table?.isWarlock}Finishing the rest brings back your Pact Magic slots.{/if}
			</p>
			<div class="row">
				<button class="btn btn-sm btn-primary" disabled={!canSpendHitDie(draft)} onclick={spend}>
					<Icon name="dice" size={16} /> Spend a hit die
				</button>
				<button class="btn btn-sm" onclick={() => finish(finishShortRest(draft, table), 'Short rest finished.')}>Finish short rest</button>
			</div>
			{#if left === 0}<p class="field-hint">No hit dice left. A long rest brings some back.</p>{/if}
		</div>
	{:else if open === 'long'}
		<div class="panel-in">
			{#if life === 'up'}
				<p class="small">
					Restores all hit points{Object.keys(slotsAtLevel(table, draft.level)).length ? ' and spell slots' : ''}, and
					{regained === 1 ? '1 spent hit die' : `${regained} spent hit dice`}. Temporary HP ends.
				</p>
				<button class="btn btn-sm btn-primary" onclick={() => finish(finishLongRest(draft, table), 'Long rest finished.')}>Finish long rest</button>
			{:else}
				<p class="small">A long rest needs at least 1 HP at the start.</p>
			{/if}
		</div>
	{/if}
	<p class="field-hint">Class features that come back after a rest are not tracked here.</p>
</section>

<style>
	.panel-in {
		margin-top: 0.8rem;
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--panel-2);
	}
	.panel-in > p:first-child {
		margin-top: 0;
	}
</style>
