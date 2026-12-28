<script lang="ts">
	// Equipment and notes, edited in place.
	import type { CharacterDraft } from '#lib/core/character.ts';
	import Icon from '#lib/components/Icon.svelte';
	import SrdText from './SrdText.svelte';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		srdEquipment,
		actions
	}: { draft: CharacterDraft; srdEquipment: string; actions: SheetActions } = $props();

	const uid = $props.id();
	let item = $state('');

	function add(e: SubmitEvent) {
		e.preventDefault();
		const name = item.trim();
		if (!name) return;
		if (actions.save({ ...draft, equipment: [...draft.equipment, { name, qty: 1 }] })) item = '';
	}

	function setQty(index: number, qty: number) {
		actions.save({
			...draft,
			equipment: draft.equipment.map((row, i) => (i === index ? { ...row, qty: Math.max(0, qty) } : row))
		});
	}

	function remove(index: number) {
		actions.save({ ...draft, equipment: draft.equipment.filter((_, i) => i !== index) });
	}
</script>

<section class="card" aria-labelledby="{uid}-gear">
	<h2 class="sect" id="{uid}-gear">Equipment</h2>
	{#if draft.equipment.length === 0}
		<p class="muted small">Nothing listed yet.</p>
	{/if}
	<ul>
		{#each draft.equipment as row, i (i)}
			{@const name = row.name || 'Unnamed item'}
			<li>
				<span class="name">{name}</span>
				<span class="stepper">
					<button class="step" aria-label={`Fewer ${name}`} disabled={row.qty <= 0} onclick={() => setQty(i, row.qty - 1)}>−</button>
					<span class="qty num">{row.qty}</span>
					<button class="step" aria-label={`More ${name}`} onclick={() => setQty(i, row.qty + 1)}>+</button>
				</span>
				<button class="btn btn-sm btn-icon btn-danger" aria-label={`Remove ${name}`} onclick={() => remove(i)}>
					<Icon name="trash" size={15} />
				</button>
			</li>
		{/each}
	</ul>
	<form class="add" onsubmit={add}>
		<input class="input" type="text" aria-label="New item" placeholder="Rope, 50 feet" bind:value={item} />
		<button class="btn btn-sm" type="submit" disabled={!item.trim()}>Add item</button>
	</form>
	{#if srdEquipment}
		<details>
			<summary class="small gold">SRD starting equipment for {draft.className}</summary>
			<SrdText text={srdEquipment} />
		</details>
	{/if}
</section>

<section class="card" aria-labelledby="{uid}-notes">
	<h2 class="sect" id="{uid}-notes">Notes</h2>
	<textarea
		rows="4"
		aria-labelledby="{uid}-notes"
		value={draft.notes}
		onchange={(e) => actions.save({ ...draft, notes: e.currentTarget.value }, 'Notes saved.')}
	></textarea>
</section>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.35rem 0;
		border-bottom: 1px solid var(--line);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.qty {
		min-width: 1.8rem;
		text-align: center;
		font-weight: 700;
	}
	.add {
		display: flex;
		gap: 0.5rem;
		margin-top: 0.7rem;
	}
	.add .input {
		flex: 1;
		min-width: 0;
	}
	summary {
		min-height: 44px;
		display: flex;
		align-items: center;
		cursor: pointer;
	}
</style>
