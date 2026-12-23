<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import {
		listCustom,
		removeCustom,
		importCustom,
		exportAll
	} from '#lib/stores/custom.svelte.ts';
	import {
		CUSTOM_KINDS,
		serializeCustom,
		parseCustomImport,
		type CustomEntry,
		type CustomKind
	} from '#lib/core/custom.ts';
	import Icon from '#lib/components/Icon.svelte';

	let entries = $state<CustomEntry[]>([]);
	let message = $state<{ ok: boolean; text: string } | null>(null);
	let fileInput = $state<HTMLInputElement | undefined>(undefined);

	onMount(() => {
		refresh();
	});

	function refresh() {
		entries = [...listCustom()];
	}

	function byKind(kind: CustomKind): CustomEntry[] {
		return entries.filter((e) => e.kind === kind);
	}

	function onDelete(e: CustomEntry) {
		if (confirm(`Delete ${e.name}? This cannot be undone (export first if you want a copy).`)) {
			removeCustom(e.id);
			refresh();
		}
	}

	function onExport() {
		const all = exportAll();
		if (all.length === 0) {
			message = { ok: false, text: 'Nothing to export yet.' };
			return;
		}
		const blob = new Blob([serializeCustom(all)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `campaign-forge-homebrew-${new Date().toISOString().slice(0, 10)}.json`;
		a.click();
		URL.revokeObjectURL(url);
		message = { ok: true, text: `Exported ${all.length} entries.` };
	}

	async function onImportFiles(files: FileList | null) {
		if (!files || files.length === 0) return;
		try {
			const text = await files[0].text();
			const imported = parseCustomImport(text);
			const result = importCustom(imported);
			message = {
				ok: true,
				text: `Imported ${imported.length} entries: ${result.added} new, ${result.updated} updated.`
			};
			refresh();
		} catch (e) {
			message = { ok: false, text: e instanceof Error ? e.message : String(e) };
		}
	}
</script>

<svelte:head>
	<title>Homebrew - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Homebrew</h1>
		<p class="sub">Your group's own monsters, NPCs and items. Stored on this device; export to share.</p>
	</div>
	<div class="row">
		{#each CUSTOM_KINDS as k (k.key)}
			<a class="btn btn-sm" href="/homebrew/editor?kind={k.key}">
				<Icon name="plus" size={15} /> {k.label}
			</a>
		{/each}
	</div>
</div>

<div class="row" style="margin-bottom:1rem">
	<button class="btn btn-sm btn-ghost" onclick={onExport}>
		<Icon name="download" size={15} /> Export all
	</button>
	<button class="btn btn-sm btn-ghost" onclick={() => fileInput?.click()}>
		<Icon name="upload" size={15} /> Import
	</button>
	<input
		bind:this={fileInput}
		type="file"
		aria-label="Import homebrew JSON file"
		accept=".json,application/json"
		style="display:none"
		onchange={(e) => onImportFiles((e.target as HTMLInputElement).files)}
	/>
</div>

{#if message}
	<p class="small {message.ok ? 'ok' : 'error'}">{message.text}</p>
{/if}

{#if entries.length === 0}
	<div class="empty">
		<div class="e-title">No homebrew yet</div>
		<p class="small" style="margin:0">
			Miss a monster or want an NPC for tonight? <a href="/homebrew/editor?kind=monster">Make one</a>
			and it will show up in the compendium search too.
		</p>
	</div>
{:else}
	{#each CUSTOM_KINDS as k (k.key)}
		{@const list = byKind(k.key)}
		{#if list.length}
			<div class="card">
				<div class="row" style="justify-content: space-between">
					<div class="sect" style="flex:1">{k.plural}</div>
					<span class="badge num">{list.length}</span>
				</div>
				{#each list as e (e.id)}
					<div class="brew-row">
						<div style="min-width:0">
							<a class="brew-name" href="/homebrew/{e.kind}/{e.id}">{e.name}</a>
							<p class="faint small" style="margin:0">
								Updated {new Date(e.updatedAt).toLocaleDateString()}
							</p>
						</div>
						<div class="row" style="flex-shrink:0">
							<a class="btn btn-sm btn-ghost" href="/homebrew/{e.kind}/{e.id}">View</a>
							<a class="btn btn-sm btn-ghost" aria-label={`Edit ${e.name}`} href="/homebrew/editor?kind={e.kind}&edit={e.id}">
								<Icon name="pencil" size={15} />
							</a>
							<button class="btn btn-sm btn-icon btn-danger" aria-label={`Delete ${e.name}`}
								onclick={() => onDelete(e)}>
								<Icon name="trash" size={15} />
							</button>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	{/each}
{/if}

<style>
	.brew-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 0.55rem 0;
		border-top: 1px solid var(--line);
	}
	.brew-row:first-of-type {
		border-top: none;
	}
	.brew-name {
		font-family: var(--font-display);
		font-size: 1.1rem;
		font-weight: 700;
		color: var(--text);
	}
	.brew-name:hover {
		color: var(--gold);
		text-decoration: none;
	}
</style>