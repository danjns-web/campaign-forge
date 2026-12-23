<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { listCharacters, removeCharacter } from '#lib/stores/characters.svelte.ts';
	import { computeCharacter, type Character } from '#lib/core/character.ts';
	import Icon from '#lib/components/Icon.svelte';

	let characters = $state<Character[]>([]);

	onMount(() => {
		refresh();
	});

	function refresh() {
		characters = [...listCharacters()];
	}

	function onDelete(c: Character) {
		if (confirm(`Delete ${c.draft.name || 'this character'}?`)) {
			try {
				removeCharacter(c.id);
				refresh();
			} catch {
				// The storage error is already surfaced by the global banner.
			}
		}
	}
</script>

<svelte:head>
	<title>Characters - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Characters</h1>
		<p class="sub">Saved on this device.</p>
	</div>
	<button class="btn btn-primary" onclick={() => goto('/characters/new')}>
		<Icon name="plus" size={18} /> New character
	</button>
</div>

{#if characters.length === 0}
	<div class="empty">
		<div class="e-title">No characters yet</div>
		<p class="small" style="margin:0 0 0.9rem">
			Build one and it will be saved here on this device.
		</p>
		<button class="btn btn-primary" onclick={() => goto('/characters/new')}>
			<Icon name="plus" size={16} /> Create your first character
		</button>
	</div>
{:else}
	<div class="grid cols-2">
		{#each characters as c (c.id)}
			{@const comp = computeCharacter(c.draft)}
			<div class="card char-card">
				<div class="row" style="justify-content: space-between; align-items: flex-start">
					<div>
						<a class="char-name" href="/characters/{c.id}">{c.draft.name || 'Unnamed'}</a>
						<p class="muted small" style="margin:0.1rem 0 0">
							Level {c.draft.level} {c.draft.className || ''}
							{#if c.draft.raceName}· {c.draft.raceName}{/if}
						</p>
					</div>
					<span class="badge badge-gold num">+{comp.proficiency} prof</span>
				</div>
				<div class="row" style="margin-top:0.55rem">
					{#if c.draft.armorClass !== null}
						<span class="badge num">AC {c.draft.armorClass}</span>
					{/if}
					{#if comp.maxHp > 0}
						<span class="badge num">{comp.maxHp} HP</span>
					{/if}
					<span class="badge num">init {comp.modifiers.dex >= 0 ? '+' : ''}{comp.modifiers.dex}</span>
				</div>
				<div class="row" style="margin-top:0.8rem">
					<button class="btn btn-sm" onclick={() => goto(`/characters/${c.id}`)}>Open sheet</button>
					<button class="btn btn-sm btn-ghost" onclick={() => goto(`/characters/new?edit=${c.id}`)}>
						<Icon name="pencil" size={15} /> Edit
					</button>
					<button class="btn btn-sm btn-danger" aria-label={`Delete ${c.draft.name || 'character'}`} onclick={() => onDelete(c)}>
						<Icon name="trash" size={15} />
					</button>
				</div>
				<p class="faint small" style="margin:0.5rem 0 0">Updated {new Date(c.updatedAt).toLocaleDateString()}</p>
			</div>
		{/each}
	</div>
{/if}

{#if characters.length > 0}
	<p class="small faint">Characters stay on this device only. Cross-device sync is dormant until a backend is chosen.</p>
{/if}

<style>
	.char-name {
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 700;
		color: var(--text);
	}
	.char-name:hover {
		color: var(--gold);
		text-decoration: none;
	}
</style>