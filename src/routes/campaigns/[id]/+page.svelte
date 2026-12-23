<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import {
		getCampaign,
		updateCampaign,
		removeCampaign,
		newNoteId,
		type Campaign,
		type JournalNote
	} from '#lib/stores/campaigns.svelte.ts';
	import { listCharacters } from '#lib/stores/characters.svelte.ts';
	import { newEncounter } from '#lib/core/combat.ts';
	import Icon from '#lib/components/Icon.svelte';

	let campaign = $state<Campaign | null>(null);
	let missing = $state(false);
	let characters = $state(listCharacters());
	let selectedNoteId = $state<string | null>(null);
	let newEncounterName = $state('');
	// working copies for the note being edited
	let noteTitle = $state('');
	let noteBody = $state('');

	$effect(() => {
		const id = page.params.id;
		campaign = id ? (getCampaign(id) ?? null) : null;
		missing = !campaign;
		characters = listCharacters();
	});

	const selectedNote = $derived(
		campaign?.notes.find((n) => n.id === selectedNoteId) ?? null
	);

	$effect(() => {
		if (selectedNote) {
			noteTitle = selectedNote.title;
			noteBody = selectedNote.body;
		}
	});

	function patch(fn: (c: Campaign) => Campaign) {
		const id = page.params.id;
		if (!id) return;
		campaign = updateCampaign(id, fn) ?? null;
	}

	function toggleCharacter(charId: string, on: boolean) {
		patch((c) => ({
			...c,
			characterIds: on
				? [...new Set([...c.characterIds, charId])]
				: c.characterIds.filter((x) => x !== charId)
		}));
	}

	function selectNote(id: string | null) {
		selectedNoteId = id;
	}

	function createNote() {
		const note: JournalNote = {
			id: newNoteId(),
			title: 'Untitled entry',
			body: '',
			updatedAt: new Date().toISOString()
		};
		patch((c) => ({ ...c, notes: [note, ...c.notes] }));
		selectedNoteId = note.id;
	}

	function saveNote() {
		if (!selectedNoteId) return;
		patch((c) => ({
			...c,
			notes: c.notes.map((n) =>
				n.id === selectedNoteId
					? { ...n, title: noteTitle.trim() || 'Untitled entry', body: noteBody, updatedAt: new Date().toISOString() }
					: n
			)
		}));
	}

	function deleteNote() {
		if (!selectedNoteId) return;
		const note = campaign?.notes.find((n) => n.id === selectedNoteId);
		if (confirm(`Delete journal entry "${note?.title ?? ''}"?`)) {
			patch((c) => ({ ...c, notes: c.notes.filter((n) => n.id !== selectedNoteId) }));
			selectedNoteId = null;
		}
	}

	function createEncounter() {
		const enc = newEncounter(newEncounterName || 'Encounter');
		newEncounterName = '';
		patch((c) => ({ ...c, encounters: [enc, ...c.encounters] }));
		goto(`/campaigns/${page.params.id}/combat/${enc.id}`);
	}

	function deleteEncounter(eid: string) {
		if (confirm('Delete this encounter?')) {
			patch((c) => ({ ...c, encounters: c.encounters.filter((e) => e.id !== eid) }));
		}
	}

	function onDeleteCampaign() {
		if (!campaign) return;
		if (confirm(`Delete campaign "${campaign.name}"? Characters are kept.`)) {
			removeCampaign(campaign.id);
			goto('/campaigns');
		}
	}
</script>

<svelte:head>
	<title>{campaign?.name ?? 'Campaign'} - Campaign Forge</title>
</svelte:head>

<p style="margin: 1rem 0 0.8rem">
	<a class="btn btn-sm btn-ghost" href="/campaigns"><Icon name="back" size={15} /> Campaigns</a>
</p>

{#if missing}
	<div class="card"><p class="error">Campaign not found on this device.</p></div>
{:else if campaign}
	<div class="page-head" style="margin-top:0.4rem">
		<div>
			<h1 style="margin:0">{campaign.name}</h1>
			<p class="sub">Started {new Date(campaign.createdAt).toLocaleDateString()}</p>
		</div>
		<div class="row">
			<a class="btn btn-sm" href="/vtt?campaign={campaign.id}">
				<Icon name="map" size={15} /> Battle map
			</a>
			<button class="btn btn-sm btn-danger" onclick={onDeleteCampaign}>
				<Icon name="trash" size={15} /> Delete campaign
			</button>
		</div>
	</div>

	<div class="camp-grid">
		<div class="stack">
			<div class="card">
				<div class="sect">Party</div>
				{#if characters.length === 0}
					<p class="muted small">
						No characters on this device yet.
						<a href="/characters/new">Build one</a> and tick it here.
					</p>
				{:else}
					{#each characters as c (c.id)}
						<label class="check">
							<input
								type="checkbox"
								checked={campaign.characterIds.includes(c.id)}
								onchange={(e) => toggleCharacter(c.id, (e.target as HTMLInputElement).checked)}
							/>
							<span>{c.draft.name || 'Unnamed'}</span>
							<span class="muted small">lv {c.draft.level} {c.draft.className}</span>
						</label>
					{/each}
				{/if}
			</div>

			<div class="card">
				<div class="sect">Encounters</div>
				<div class="row" style="margin-bottom:0.6rem">
					<input
						class="input"
						type="text"
						placeholder="Encounter name, e.g. Ambush at the mill"
						bind:value={newEncounterName}
						onkeydown={(e) => e.key === 'Enter' && createEncounter()}
						style="flex:1; min-width: 10rem"
					/>
					<button class="btn btn-sm" onclick={createEncounter}>
						<Icon name="plus" size={15} /> New
					</button>
				</div>
				{#if campaign.encounters.length === 0}
					<p class="muted small">No encounters yet. Make one, add combatants and roll initiative.</p>
				{:else}
					{#each campaign.encounters as e (e.id)}
						<div class="enc-row">
							<div style="min-width:0">
								<a class="enc-name" href="/campaigns/{campaign.id}/combat/{e.id}">{e.name}</a>
								<p class="faint small" style="margin:0">
									{e.combatants.length} combatants · round {e.round}
								</p>
							</div>
							<div class="row" style="flex-shrink:0">
								<a class="btn btn-sm" href="/campaigns/{campaign.id}/combat/{e.id}">Open</a>
								<button class="btn btn-sm btn-icon btn-danger" aria-label={`Delete ${e.name}`}
									onclick={() => deleteEncounter(e.id)}>
									<Icon name="trash" size={15} />
								</button>
							</div>
						</div>
					{/each}
				{/if}
			</div>
		</div>

		<div class="stack">
			<div class="card">
				<div class="row" style="justify-content: space-between">
					<div class="sect" style="flex:1">Journal</div>
					<button class="btn btn-sm btn-ghost" onclick={createNote}>
						<Icon name="plus" size={15} /> New entry
					</button>
				</div>
				{#if campaign.notes.length === 0}
					<p class="muted small">Session notes, NPC names, loot lists. Nothing yet.</p>
				{:else}
					<div class="note-list">
						{#each campaign.notes as n (n.id)}
							<button
								class="note-item"
								class:on={n.id === selectedNoteId}
								aria-pressed={n.id === selectedNoteId}
								onclick={() => selectNote(n.id === selectedNoteId ? null : n.id)}
							>
								<span class="note-title">{n.title}</span>
								<span class="faint small num">{new Date(n.updatedAt).toLocaleDateString()}</span>
							</button>
						{/each}
					</div>
				{/if}

				{#if selectedNote}
					<div class="note-editor">
						<label>
							Title
							<input class="input" type="text" bind:value={noteTitle} />
						</label>
						<label>
							Entry
							<textarea rows="8" bind:value={noteBody} placeholder="What happened…"></textarea>
						</label>
						<div class="row">
							<button class="btn btn-sm btn-primary" onclick={saveNote}>
								<Icon name="check" size={15} /> Save
							</button>
							<button class="btn btn-sm btn-danger" onclick={deleteNote}>
								<Icon name="trash" size={15} /> Delete
							</button>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	@media (min-width: 900px) {
		.camp-grid {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 0 1rem;
			align-items: start;
		}
	}
	.enc-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.7rem;
		padding: 0.5rem 0;
		border-top: 1px solid var(--line);
	}
	.enc-row:first-of-type {
		border-top: none;
	}
	.enc-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 1.05rem;
		color: var(--text);
	}
	.enc-name:hover {
		color: var(--gold);
		text-decoration: none;
	}
	.note-list {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-bottom: 0.6rem;
	}
	.note-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.5rem 0.7rem;
		border-radius: 9px;
		border: 1px solid var(--line);
		background: var(--panel-2);
		color: var(--text);
		cursor: pointer;
		text-align: left;
		min-height: 44px;
	}
	.note-item:hover {
		border-color: var(--gold-soft);
	}
	.note-item.on {
		border-color: var(--gold-soft);
		background: var(--gold-faint);
	}
	.note-title {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.note-editor {
		border-top: 1px solid var(--line);
		padding-top: 0.4rem;
	}
</style>