<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { listCharacters, removeCharacter, mergeCharacters } from '#lib/stores/characters.svelte.ts';
	import { computeCharacter, type Character } from '#lib/core/character.ts';
	import { currentHp } from '#lib/core/play.ts';
	import { getInviteCode, replaceInviteCode, initSettings } from '#lib/stores/settings.svelte.ts';
	import { healthCheck, pullCharacters, pushCharacter } from '#lib/sync.ts';
	import Icon from '#lib/components/Icon.svelte';

	let characters = $state<Character[]>([]);
	let inviteInput = $state('');
	let syncStatus = $state<'idle' | 'working' | 'done' | 'error'>('idle');
	let syncMessage = $state('');
	let serverConfigured = $state<boolean | null>(null);

	onMount(() => {
		initSettings();
		refresh();
		inviteInput = getInviteCode();
		healthCheck().then((h) => (serverConfigured = h.syncConfigured));
	});

	function refresh() {
		characters = [...listCharacters()];
	}

	async function syncNow() {
		if (!inviteInput.trim()) {
			syncStatus = 'error';
			syncMessage = 'Enter your group invite code first.';
			return;
		}
		try {
			replaceInviteCode(inviteInput);
		} catch (e) {
			syncStatus = 'error';
			syncMessage = e instanceof Error ? e.message : String(e);
			return;
		}
		syncStatus = 'working';
		syncMessage = '';

		const pulled = await pullCharacters();
		if (!pulled.ok) {
			syncStatus = 'error';
			syncMessage = pulled.error ?? 'sync failed';
			return;
		}
		try {
			mergeCharacters(pulled.characters ?? []);
		} catch (e) {
			syncStatus = 'error';
			syncMessage = e instanceof Error ? e.message : String(e);
			return;
		}

		let pushed = 0;
		let pushError = '';
		for (const c of listCharacters()) {
			const r = await pushCharacter(c);
			if (r.ok) pushed++;
			else pushError = r.error ?? 'push failed';
		}
		syncStatus = 'done';
		syncMessage = `Pulled ${pulled.characters?.length ?? 0}, pushed ${pushed}${pushError ? ` (${pushError})` : ''}.`;
		refresh();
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
		<p class="sub">Saved locally and synced when configured.</p>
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
						<span class="badge num">{currentHp(c.draft)}/{comp.maxHp} HP</span>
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

<div class="card">
	<div class="sect">Group sync</div>
	{#if serverConfigured === null}
		<p class="small muted">Checking server…</p>
	{:else if !serverConfigured}
		<p class="small muted">This deployment has no sync server configured. Characters stay on this device only.</p>
	{:else}
		<p class="small muted">Enter the invite code your group was given. Sync pulls the group's characters, then pushes yours up.</p>
		<div class="row">
			<input class="input" type="password" placeholder="Invite code" bind:value={inviteInput} style="max-width: 16rem" />
			<button class="btn btn-primary" disabled={syncStatus === 'working'} onclick={syncNow}>
				{syncStatus === 'working' ? 'Syncing…' : 'Sync now'}
			</button>
		</div>
		{#if syncStatus === 'done'}<p class="small ok">{syncMessage}</p>{/if}
		{#if syncStatus === 'error'}<p class="small error">{syncMessage}</p>{/if}
	{/if}
</div>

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
