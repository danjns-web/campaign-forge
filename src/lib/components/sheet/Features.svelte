<script lang="ts">
	import type { CharacterDraft } from '#lib/core/character.ts';
	import type { SrdArchetype } from '#lib/core/srd.ts';
	import type { Feature } from '#lib/core/features.ts';
	import SrdText from './SrdText.svelte';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		features,
		archetypes,
		archetype,
		subclassFeatures,
		pickedAt,
		subtypesName,
		actions
	}: {
		draft: CharacterDraft;
		features: Feature[];
		archetypes: SrdArchetype[];
		/** the chosen subclass, when it is in the bundle */
		archetype: SrdArchetype | undefined;
		subclassFeatures: Feature[];
		pickedAt: number | null;
		subtypesName: string;
		actions: SheetActions;
	} = $props();

	const uid = $props.id();
	const canPick = $derived(archetypes.length > 0 && pickedAt !== null && draft.level >= pickedAt);
	const pickLabel = $derived(subtypesName.replace(/s$/, '') || 'Subclass');

	function pick(select: HTMLSelectElement) {
		const name = select.value;
		const message = name ? `Subclass set to ${name}.` : 'Subclass cleared.';
		if (!actions.save({ ...draft, subclass: name }, message)) select.value = archetype?.name ?? '';
	}
</script>

{#snippet list(items: Feature[])}
	<ul>
		{#each items as f, i (i)}
			<li>
				{#if f.text}
					<details>
						<summary><span class="lv small num">Level {f.level}</span> <span class="f-name">{f.name}</span></summary>
						<SrdText text={f.text} />
					</details>
				{:else}
					<div class="plain"><span class="lv small num">Level {f.level}</span> {f.name}</div>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<section class="card" aria-labelledby="features-title">
	<h2 class="sect" id="features-title">Class features</h2>
	{@render list(features)}

	{#if canPick}
		<label for="{uid}-sub">{pickLabel}</label>
		<select id="{uid}-sub" value={archetype?.name ?? ''} onchange={(e) => pick(e.currentTarget)}>
			<option value="">Not chosen</option>
			{#each archetypes as a (a.slug)}<option value={a.name}>{a.name}</option>{/each}
		</select>
		<p class="field-hint">Only options in the SRD 5.1 are listed. Keep anything else in your notes.</p>
	{/if}
	{#if archetype}
		<h3 class="sub">{archetype.name}</h3>
		{@render list(subclassFeatures)}
	{:else if draft.subclass}
		<p class="small muted">{draft.subclass} is saved on this character, but its text is not in the SRD data.</p>
	{/if}
</section>

<style>
	ul {
		list-style: none;
		margin: 0 0 0.6rem;
		padding: 0;
	}
	li {
		border-bottom: 1px solid var(--line);
	}
	summary,
	.plain {
		min-height: 44px;
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	summary {
		cursor: pointer;
	}
	.lv {
		flex: 0 0 4.2rem;
		color: var(--muted);
	}
	.f-name {
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: var(--gold-soft);
		text-underline-offset: 4px;
	}
	details[open] {
		padding-bottom: 0.6rem;
	}
	.sub {
		margin: 1rem 0 0.2rem;
		color: var(--gold);
	}
</style>
