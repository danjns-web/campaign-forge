<script lang="ts">
	import {
		ABILITY_KEYS,
		ABILITY_LABELS,
		averageDieRoll,
		computeCharacter,
		type AbilityKey,
		type CharacterDraft
	} from '#lib/core/character.ts';
	import { pactSlotLevel, slotsAtLevel, type ClassTable } from '#lib/core/class-tables.ts';
	import { canImprove, isAsiLevel, levelUp } from '#lib/core/play.ts';
	import type { Feature } from '#lib/core/features.ts';
	import { roll } from '#lib/core/dice.ts';
	import { signed } from '#lib/core/attacks.ts';
	import Icon from '#lib/components/Icon.svelte';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		table,
		features,
		actions,
		onclose
	}: {
		draft: CharacterDraft;
		table: ClassTable;
		/** class and subclass features gained at the next level */
		features: Feature[];
		actions: SheetActions;
		onclose: () => void;
	} = $props();

	const uid = $props.id();
	let hpRoll = $state<number | null>(null);
	let useRoll = $state(false);
	let first = $state<AbilityKey | ''>('');
	let second = $state<AbilityKey | ''>('');

	const level = $derived(draft.level + 1);
	const sides = $derived(draft.classInfo?.hitDiceSides ?? 0);
	const fixed = $derived(
		draft.hpMode === 'max' ? sides : (draft.classInfo?.averagePerLevel ?? averageDieRoll(sides))
	);
	const asi = $derived(isAsiLevel(table, level));
	const improvements = $derived([first, second].filter((k): k is AbilityKey => k !== ''));
	const allowed = $derived(canImprove(draft, improvements));
	const next = $derived(
		levelUp(draft, table, {
			hpRoll: useRoll ? hpRoll : null,
			improvements: allowed ? improvements : []
		})
	);
	const before = $derived(computeCharacter(draft));
	const after = $derived(computeCharacter(next));

	const changes = $derived.by(() => {
		const out: string[] = [];
		const add = (label: string, was: number, now: number) => {
			if (was !== now) out.push(`${label}: ${was} to ${now}`);
		};
		add('Proficiency bonus', before.proficiency, after.proficiency);
		const slotsWas = slotsAtLevel(table, draft.level);
		const slotsNow = slotsAtLevel(table, level);
		if (table.isWarlock) {
			add('Pact Magic slots', slotsWas[1] ?? 0, slotsNow[1] ?? 0);
			add('Pact Magic slot level', pactSlotLevel(table, draft.level), pactSlotLevel(table, level));
		} else {
			for (const k of Object.keys(slotsNow).map(Number)) {
				add(`Level ${k} spell slots`, slotsWas[k] ?? 0, slotsNow[k]);
			}
		}
		add('Cantrips known', table.cantripsKnown[draft.level] ?? 0, table.cantripsKnown[level] ?? 0);
		add('Spells known', table.spellsKnown[draft.level] ?? 0, table.spellsKnown[level] ?? 0);
		return out;
	});

	function rollHp() {
		const r = roll(`d${sides}`);
		hpRoll = r.kept[0];
		useRoll = true;
		actions.showRoll(`Hit die for level ${level}`, r);
	}

	function confirmLevel() {
		if (actions.save(next, `Now level ${level}.`)) onclose();
	}
</script>

<section class="card level-up" aria-labelledby="{uid}-title">
	<h2 class="sect" id="{uid}-title">Level up to {level}</h2>

	<fieldset>
		<legend class="flabel">Hit points</legend>
		<label class="check">
			<input type="radio" name="{uid}-hp" checked={!useRoll} onchange={() => (useRoll = false)} />
			Take {fixed} ({draft.hpMode === 'max' ? 'maximum, as set on this character' : 'the fixed value'})
		</label>
		{#if hpRoll === null}
			<button class="btn btn-sm" onclick={rollHp}><Icon name="dice" size={16} /> Roll d{sides} instead</button>
		{:else}
			<label class="check">
				<input type="radio" name="{uid}-hp" checked={useRoll} onchange={() => (useRoll = true)} />
				Use the roll: {hpRoll}
			</label>
		{/if}
	</fieldset>

	{#if asi}
		<fieldset>
			<legend class="flabel">Ability Score Improvement</legend>
			<p class="small muted">Add 1 to two abilities, or choose the same one twice to add 2. The limit is 20.</p>
			<div class="asi">
				<div>
					<label for="{uid}-a">First +1</label>
					<select id="{uid}-a" bind:value={first}>
						<option value="">Decide later</option>
						{#each ABILITY_KEYS as k (k)}<option value={k} disabled={!canImprove(draft, [k])}>{ABILITY_LABELS[k]} ({draft.scores[k]})</option>{/each}
					</select>
				</div>
				<div>
					<label for="{uid}-b">Second +1</label>
					<select id="{uid}-b" bind:value={second}>
						<option value="">Decide later</option>
						{#each ABILITY_KEYS as k (k)}<option value={k} disabled={!canImprove(draft, first ? [first, k] : [k])}>{ABILITY_LABELS[k]} ({draft.scores[k]})</option>{/each}
					</select>
				</div>
			</div>
			{#if !allowed}
				<p class="small error" role="alert">That would take a score above 20. Choose another ability.</p>
			{:else if improvements.length < 2}
				<p class="field-hint">To add these points later, change the scores with Edit.</p>
			{/if}
		</fieldset>
	{/if}

	<h3 class="flabel">What changes</h3>
	<ul class="small">
		<li>
			Maximum HP: {before.maxHp} to {after.maxHp}
			<span class="gold num">({signed(after.maxHp - before.maxHp)}, including Constitution {signed(after.modifiers.con)})</span>
		</li>
		{#each changes as c (c)}<li>{c}</li>{/each}
		{#each features as f, i (i)}<li>New: {f.name}</li>{/each}
	</ul>

	<div class="row">
		<button class="btn btn-primary btn-sm" disabled={!allowed} onclick={confirmLevel}>Go up to level {level}</button>
		<button class="btn btn-ghost btn-sm" onclick={onclose}>Cancel</button>
	</div>
</section>

<style>
	.level-up {
		border-color: var(--gold-soft);
	}
	fieldset {
		border: none;
		margin: 0 0 0.6rem;
		padding: 0;
		min-width: 0;
	}
	legend {
		padding: 0;
	}
	h3.flabel {
		font-family: var(--font-body);
	}
	.asi {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.7rem;
	}
	.asi label {
		margin-top: 0;
	}
	ul {
		margin: 0 0 0.9rem;
		padding-left: 1.2rem;
	}
</style>
