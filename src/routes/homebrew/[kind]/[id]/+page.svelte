<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { getCustom, removeCustom } from '#lib/stores/custom.svelte.ts';
	import { isCustomKind, statblockPropsFromCustom, type CustomCreatureData, type CustomItemData } from '#lib/core/custom.ts';
	import { ABILITY_LABELS } from '#lib/core/character.ts';
	import Statblock from '#lib/components/Statblock.svelte';
	import Icon from '#lib/components/Icon.svelte';

	const kind = $derived(page.params.kind ?? '');
	const id = $derived(page.params.id ?? '');

	const entry = $derived.by(() => {
		if (!isCustomKind(kind)) return null;
		return getCustom(id) ?? null;
	});

	const valid = $derived(isCustomKind(kind) && entry?.kind === kind);

	function onDelete() {
		if (!entry) return;
		if (confirm(`Delete ${entry.name}? This cannot be undone.`)) {
			removeCustom(entry.id);
			goto('/homebrew');
		}
	}
</script>

<svelte:head>
	<title>{entry?.name ?? 'Homebrew'} - Campaign Forge</title>
</svelte:head>

<p style="margin: 1rem 0 0.8rem">
	<a class="btn btn-sm btn-ghost" href="/homebrew"><Icon name="back" size={16} /> Homebrew</a>
</p>

{#if !isCustomKind(kind)}
	<div class="card"><p class="error">Unknown content kind.</p></div>
{:else if !entry || !valid}
	<div class="card">
		<p class="error">Not found on this device. Maybe it was imported on another device?
			<a href="/homebrew">Back to homebrew</a>.</p>
	</div>
{:else if entry.kind === 'item'}
	{@const d = entry.data as CustomItemData}
	<div class="row" style="justify-content: flex-end; margin-bottom:0.6rem">
		<a class="btn btn-sm" href="/homebrew/editor?kind=item&edit={entry.id}">
			<Icon name="pencil" size={15} /> Edit
		</a>
		<button class="btn btn-sm btn-danger" onclick={onDelete}>
			<Icon name="trash" size={15} /> Delete
		</button>
	</div>
	<div class="card">
		<div class="row" style="justify-content: space-between; align-items: flex-start; gap: 0.6rem">
			<h1 style="margin:0">{entry.name}</h1>
			<span class="badge badge-gold">homebrew item</span>
		</div>
		<p class="muted small" style="margin:0.3rem 0 0.8rem">
			{#if d.category}{d.category}{/if}
			{#if d.rarity} · {d.rarity}{/if}
			{#if d.attunement} · requires attunement{/if}
		</p>
		<p style="white-space: pre-wrap">{d.desc}</p>
	</div>
{:else}
	{@const d = entry.data as CustomCreatureData}
	<div class="row" style="justify-content: flex-end; margin-bottom:0.6rem">
		<a class="btn btn-sm" href="/homebrew/editor?kind={entry.kind}&edit={entry.id}">
			<Icon name="pencil" size={15} /> Edit
		</a>
		<button class="btn btn-sm btn-danger" onclick={onDelete}>
			<Icon name="trash" size={15} /> Delete
		</button>
	</div>
	<Statblock props={statblockPropsFromCustom(entry, ABILITY_LABELS)} />
	{#if entry.kind === 'npc'}
		<p class="small faint">NPC statblocks use the monster format on purpose: one card, one look at the table.</p>
	{/if}
{/if}