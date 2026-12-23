<script lang="ts">
	import {
		parseNotation,
		rollTerm,
		quickRollMode,
		rollPool,
		poolFromCounts,
		poolNotation,
		POOL_SIDES,
		POOL_MAX_PER_DIE,
		type RollMode,
		type RollResult,
		type PoolRollResult
	} from '#lib/core/dice.ts';
	import { listHistory, addHistory, clearHistory } from '#lib/stores/history.svelte.ts';
	import { getInviteCode } from '#lib/stores/settings.svelte.ts';
	import { pushHistoryEntry } from '#lib/sync.ts';
	import Icon from '#lib/components/Icon.svelte';

	let notation = $state('d20');
	let mode = $state<RollMode>('normal');
	let result = $state<RollResult | null>(null);
	let error = $state('');
	let history = $state<RollResult[]>([]);

	// dice pool picker: counts per die type + modifier, one roll fires all
	let poolCounts = $state<Record<number, number>>({
		4: 0,
		6: 0,
		8: 0,
		10: 0,
		12: 0,
		20: 0,
		100: 0
	});
	let poolMod = $state(0);
	let poolResult = $state<PoolRollResult | null>(null);

	const pool = $derived(poolFromCounts(poolCounts, poolMod));
	const poolPreview = $derived(pool.dice.length === 0 ? '' : poolNotation(pool));
	const poolEmpty = $derived(pool.dice.length === 0 && poolMod === 0);

	const quickRolls = ['d20', 'd4', 'd6', 'd8', 'd10', 'd12', 'd100', '2d6+3', '4d6'];

	function bump(sides: number, delta: number) {
		poolCounts[sides] = Math.max(0, Math.min(POOL_MAX_PER_DIE, poolCounts[sides] + delta));
	}

	function bumpMod(delta: number) {
		poolMod = Math.max(-50, Math.min(50, poolMod + delta));
	}

	function clearPool() {
		for (const s of POOL_SIDES) poolCounts[s] = 0;
		poolMod = 0;
		poolResult = null;
	}

	function doPoolRoll() {
		error = '';
		try {
			const r = rollPool(pool);
			poolResult = r;
			addHistory(r);
			history = listHistory();
			if (getInviteCode()) {
				// fire and forget: history sync is best effort
				pushHistoryEntry(r).catch(() => {});
			}
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function doRoll(text?: string, rollMode?: RollMode) {
		error = '';
		const input = (text ?? notation).trim();
		const useMode = rollMode ?? mode;
		try {
			const term = parseNotation(input);
			const r = rollTerm(term, useMode);
			result = r;
			addHistory(r);
			history = listHistory();
			if (getInviteCode()) {
				// fire and forget: history sync is best effort
				pushHistoryEntry(r).catch(() => {});
			}
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function doQuickRoll(text: string) {
		doRoll(text, quickRollMode(text, mode));
	}

	function rollD20(withMode: RollMode) {
		notation = 'd20';
		mode = withMode;
		doRoll('d20', withMode);
	}

	function onClearHistory() {
		clearHistory();
		history = listHistory();
	}

	history = listHistory();
</script>

<svelte:head>
	<title>Dice - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Dice roller</h1>
		<p class="sub">Pools, notation, advantage. History stays on this device.</p>
	</div>
</div>

{#if poolResult}
	<div class="card" style="text-align: center">
		<div class="roll-ring num">{poolResult.total}</div>
		<p class="muted" style="margin-bottom: 0.4rem">
			<strong class="gold">{poolResult.notation}</strong>
			{#if poolResult.modifier !== 0}
				({poolResult.modifier > 0 ? '+' : ''}{poolResult.modifier})
			{/if}
		</p>
		<div class="row" style="justify-content: center">
			{#each poolResult.entries as e (e.sides)}
				<span class="chip num">d{e.sides}: {e.values.join(', ')}</span>
			{/each}
		</div>
	</div>
{/if}

<div class="card">
	<div class="sect">Dice pool</div>
	<p class="muted small" style="margin-top:-0.4rem">Pick your dice and a modifier, then roll them all at once.</p>
	<div class="pool-grid">
		{#each POOL_SIDES as sides (sides)}
			<div class="pool-card" class:lit={poolCounts[sides] > 0}>
				<span class="p-label">d{sides}{sides === 100 ? ' / %' : ''}</span>
				<span class="stepper">
					<button
						class="step"
						aria-label={`Fewer d${sides}`}
						onclick={() => bump(sides, -1)}
						disabled={poolCounts[sides] === 0}>−</button
					>
					<span class="step-count num" aria-label={`${poolCounts[sides]} d${sides}`}>
						{poolCounts[sides]}
					</span>
					<button
						class="step"
						aria-label={`More d${sides}`}
						onclick={() => bump(sides, 1)}
						disabled={poolCounts[sides] >= POOL_MAX_PER_DIE}>+</button
					>
				</span>
			</div>
		{/each}
		<div class="pool-card" class:lit={poolMod !== 0}>
			<span class="p-label">Modifier</span>
			<span class="stepper">
				<button
					class="step"
					aria-label="Lower modifier"
					onclick={() => bumpMod(-1)}
					disabled={poolMod <= -50}>−</button
				>
				<span class="step-count num" aria-label={`Modifier ${poolMod}`}>
					{poolMod > 0 ? `+${poolMod}` : poolMod}
				</span>
				<button
					class="step"
					aria-label="Raise modifier"
					onclick={() => bumpMod(1)}
					disabled={poolMod >= 50}>+</button
				>
			</span>
		</div>
	</div>
	<div class="row" style="margin-top: 0.9rem">
		<button class="btn btn-primary" style="min-height: 52px; padding-inline: 1.4rem; font-size: 1.05rem"
			onclick={doPoolRoll} disabled={pool.dice.length === 0}>
			<Icon name="dice" size={20} />
			Roll pool{poolPreview ? `: ${poolPreview}` : ''}
		</button>
		<button class="btn btn-ghost" onclick={clearPool} disabled={poolEmpty}>Clear</button>
	</div>
</div>

<div class="card">
	<div class="sect">Custom roll</div>
	<div class="row">
		<input
			class="input"
			type="text"
			placeholder="e.g. 2d6+3 or d20"
			bind:value={notation}
			onkeydown={(e) => e.key === 'Enter' && doRoll()}
			style="max-width: 14rem"
		/>
		<button class="btn btn-primary" onclick={() => doRoll()}>Roll</button>
	</div>
	<div class="row" style="margin-top: 0.7rem">
		<div class="seg" role="group" aria-label="Roll mode">
			<button class:on={mode === 'normal'} aria-pressed={mode === 'normal'} onclick={() => (mode = 'normal')}>Normal</button>
			<button class:on={mode === 'advantage'} aria-pressed={mode === 'advantage'} onclick={() => (mode = 'advantage')}>Advantage</button>
			<button class:on={mode === 'disadvantage'} aria-pressed={mode === 'disadvantage'} onclick={() => (mode = 'disadvantage')}>Disadvantage</button>
		</div>
	</div>
	<p class="small faint" style="margin:0.5rem 0 0.7rem">Advantage/disadvantage roll two d20s and keep the higher/lower die.</p>
	<div class="row">
		{#each quickRolls as q (q)}
			<button class="btn btn-sm btn-ghost" onclick={() => doQuickRoll(q)}>{q}</button>
		{/each}
		<button class="btn btn-sm btn-ghost" onclick={() => rollD20('advantage')}>d20 adv</button>
		<button class="btn btn-sm btn-ghost" onclick={() => rollD20('disadvantage')}>d20 dis</button>
	</div>
</div>

{#if error}
	<p class="error">{error}</p>
{/if}

{#if result}
	<div class="card" style="text-align:center">
		<div class="roll-ring num" class:crit={result.total <= 0 || (result.notation === 'd20' && result.mode === 'normal' && (result.total === 1 || result.total === 20))}>
			{result.total}
		</div>
		<p class="muted num">
			<strong class="gold">{result.notation}</strong>
			{#if result.mode !== 'normal'}({result.mode}){/if}
			: rolled [{result.rolls.join(', ')}]
			{#if result.mode !== 'normal'}→ kept {result.kept.join(', ')}{/if}
			{result.modifier !== 0 ? `${result.modifier >= 0 ? '+' : ''}${result.modifier}` : ''}
		</p>
	</div>
{/if}

<div class="card">
	<div class="row" style="justify-content: space-between">
		<div class="sect" style="flex:1">History</div>
		{#if history.length}
			<button class="btn btn-sm btn-danger" onclick={onClearHistory}>Clear</button>
		{/if}
	</div>
	{#if history.length === 0}
		<div class="empty">
			<div class="e-title">No rolls yet</div>
			<p class="small" style="margin:0">May the dice be ever in your favour.</p>
		</div>
	{:else}
		<table>
			<tbody>
				<tr><th>When</th><th>Roll</th><th>Mode</th><th style="text-align:right">Total</th></tr>
				{#each history.slice(0, 30) as r, i (i)}
					<tr>
						<td class="small muted num">{new Date(r.at).toLocaleTimeString()}</td>
						<td class="small num">{r.notation} [{r.rolls.join(',')}]</td>
						<td class="small">{r.mode === 'normal' ? '—' : r.mode}</td>
						<td style="text-align:right"><strong class="num gold">{r.total}</strong></td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.pool-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(215px, 1fr));
		gap: 0.55rem;
		margin-top: 0.8rem;
	}
	@media (max-width: 479px) {
		.pool-grid {
			grid-template-columns: 1fr 1fr;
		}
		.pool-card {
			flex-direction: column;
			gap: 0.35rem;
		}
	}
</style>