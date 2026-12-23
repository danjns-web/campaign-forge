<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { listCampaigns, createCampaign, removeCampaign } from '#lib/stores/campaigns.svelte.ts';
	import type { Campaign } from '#lib/stores/campaigns.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';

	let campaigns = $state<Campaign[]>([]);
	let newName = $state('');

	onMount(() => {
		refresh();
	});

	function refresh() {
		campaigns = [...listCampaigns()];
	}

	function onCreate() {
		const c = createCampaign(newName);
		newName = '';
		goto(`/campaigns/${c.id}`);
	}

	function onDelete(c: Campaign) {
		if (confirm(`Delete campaign "${c.name}" with its journal and encounters? Characters are kept.`)) {
			removeCampaign(c.id);
			refresh();
		}
	}
</script>

<svelte:head>
	<title>Campaigns - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Campaigns</h1>
		<p class="sub">Group the party, keep a journal, run the initiative. Stored on this device.</p>
	</div>
</div>

<div class="card">
	<div class="row">
		<input
			class="input"
			type="text"
			placeholder="New campaign name, e.g. Depths of the Plaguelands"
			bind:value={newName}
			onkeydown={(e) => e.key === 'Enter' && onCreate()}
			style="flex:1; min-width: 12rem"
		/>
		<button class="btn btn-primary" onclick={onCreate}>
			<Icon name="plus" size={17} /> Create campaign
		</button>
	</div>
</div>

{#if campaigns.length === 0}
	<div class="empty">
		<div class="e-title">No campaigns yet</div>
		<p class="small" style="margin:0">
			A campaign holds your party list, a session journal and combat encounters with
			initiative tracking.
		</p>
	</div>
{:else}
	<div class="grid cols-2">
		{#each campaigns as c (c.id)}
			<div class="card">
				<div class="row" style="justify-content: space-between; align-items: flex-start">
					<div style="min-width:0">
						<a class="camp-name" href="/campaigns/{c.id}">{c.name}</a>
						<p class="muted small" style="margin:0.15rem 0 0">
							{c.characterIds.length} in party · {c.notes.length} journal entries ·
							{c.encounters.length} encounters
						</p>
					</div>
					<button class="btn btn-sm btn-icon btn-danger" aria-label={`Delete ${c.name}`}
						onclick={() => onDelete(c)}>
						<Icon name="trash" size={15} />
					</button>
				</div>
				<p class="faint small" style="margin:0.5rem 0 0">Updated {new Date(c.updatedAt).toLocaleDateString()}</p>
			</div>
		{/each}
	</div>
{/if}

<style>
	.camp-name {
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 700;
		color: var(--text);
	}
	.camp-name:hover {
		color: var(--gold);
		text-decoration: none;
	}
</style>