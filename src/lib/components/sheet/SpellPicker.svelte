<script lang="ts">
	import type { CharacterDraft } from '#lib/core/character.ts';
	import type { SrdSpellRecord } from '#lib/core/srd.ts';
	import { classSpells, toSheetSpell } from '#lib/core/spells.ts';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		records,
		topLevel,
		actions
	}: {
		draft: CharacterDraft;
		records: SrdSpellRecord[];
		topLevel: number;
		actions: SheetActions;
	} = $props();

	const uid = $props.id();
	let search = $state('');
	let level = $state('any');
	let everyClass = $state(false);

	const listed = $derived(classSpells(records, draft.className));
	// the bundled data has no Paladin list, so fall back to every SRD spell
	const noList = $derived(records.length > 0 && listed.length === 0);
	const known = $derived(new Set(draft.spells.map((s) => s.slug)));
	const shown = $derived(
		(everyClass || noList ? records : listed)
			.filter((s) => s.level_int <= topLevel)
			.filter((s) => level === 'any' || s.level_int === Number(level))
			.filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()))
			.sort((a, b) => a.level_int - b.level_int || a.name.localeCompare(b.name))
	);

	function add(s: SrdSpellRecord) {
		actions.save({ ...draft, spells: [...draft.spells, toSheetSpell(s)] }, `Added ${s.name}.`);
	}
</script>

<div class="picker">
	<div class="filters">
		<div>
			<label for="{uid}-search">Search spells</label>
			<input id="{uid}-search" class="input" type="search" bind:value={search} />
		</div>
		<div>
			<label for="{uid}-level">Spell level</label>
			<select id="{uid}-level" bind:value={level}>
				<option value="any">Any</option>
				<option value="0">Cantrips</option>
				{#each Array.from({ length: topLevel }, (_, i) => i + 1) as n (n)}<option value={String(n)}>Level {n}</option>{/each}
			</select>
		</div>
	</div>
	{#if noList}
		<p class="field-hint">
			The SRD data here has no {draft.className} spell list, so this shows every SRD spell. Check with your DM which ones apply.
		</p>
	{:else}
		<label class="check"><input type="checkbox" bind:checked={everyClass} /> Include other classes' spells</label>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrolling region needs keyboard access) -->
	<ul tabindex="0" aria-label="Spells you can add">
		{#each shown as s (s.slug)}
			<li>
				<span class="who">
					{s.name}
					<span class="small muted">{s.level_int === 0 ? 'Cantrip' : `Level ${s.level_int}`}, {s.school}</span>
				</span>
				{#if known.has(s.slug)}
					<span class="small muted">On sheet</span>
				{:else}
					<button class="btn btn-sm" aria-label={`Add ${s.name}`} onclick={() => add(s)}>Add</button>
				{/if}
			</li>
		{:else}
			<li class="small muted">{records.length ? 'No spells match.' : 'Loading spells.'}</li>
		{/each}
	</ul>
</div>

<style>
	.picker {
		margin-top: 0.6rem;
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--panel-2);
	}
	.filters {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		gap: 0.7rem;
	}
	.filters label {
		margin-top: 0;
	}
	.check {
		margin: 0.4rem 0 0;
	}
	ul {
		list-style: none;
		margin: 0.6rem 0 0;
		padding: 0;
		max-height: 340px;
		overflow-y: auto;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		min-height: 52px;
		padding: 0.2rem 0.3rem;
		border-bottom: 1px solid var(--line);
	}
	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
</style>
