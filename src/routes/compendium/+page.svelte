<script lang="ts">
	import {
		CATEGORIES,
		loadCategory,
		type CategoryKey,
		type GenericEntry,
		type MonsterEntry,
		type SpellEntry,
		type SrdFile
	} from '#lib/core/srd.ts';
	import { listCustom } from '#lib/stores/custom.svelte.ts';
	import { searchItems } from '#lib/core/search.ts';
	import type { CustomCreatureData, CustomItemData } from '#lib/core/custom.ts';
	import Icon from '#lib/components/Icon.svelte';

	interface Row {
		slug: string;
		name: string;
		meta: string;
		badge?: string;
		href: string;
		homebrew: boolean;
	}

	let active = $state<CategoryKey>('monsters');
	let query = $state('');
	let data = $state<SrdFile<GenericEntry> | null>(null);
	let error = $state('');

	$effect(() => {
		const key = active;
		data = null;
		error = '';
		loadCategory(key)
			.then((d) => {
				if (active === key) data = d;
			})
			.catch((e) => {
				if (active === key) error = e instanceof Error ? e.message : String(e);
			});
	});

	const activeConfig = $derived(CATEGORIES.find((c) => c.key === active)!);

	/** Homebrew rows for the categories where they belong. */
	function homebrewRows(): Row[] {
		const all = listCustom();
		const rows: Row[] = [];
		for (const e of all) {
			const cat: CategoryKey | null =
				e.kind === 'item' ? 'magicitems' : e.kind === 'monster' || e.kind === 'npc' ? 'monsters' : null;
			if (cat !== active) continue;
			let meta: string;
			if (e.kind === 'item') {
				const d = e.data as CustomItemData;
				meta = [d.rarity, 'item'].filter(Boolean).join(' ');
			} else {
				const d = e.data as CustomCreatureData;
				meta =
					e.kind === 'npc'
						? `NPC${d.type ? ` · ${d.type}` : ''}`
						: `CR ${d.challengeRating || '?'} · ${d.type || 'creature'}`;
			}
			rows.push({
				slug: e.id,
				name: e.name,
				meta,
				href: `/homebrew/${e.kind}/${e.id}`,
				homebrew: true
			});
		}
		return rows;
	}

	const rows = $derived.by((): Row[] => {
		const srdRows: Row[] = (data?.results ?? []).map((entry) => {
			if (active === 'monsters') {
				const m = entry as unknown as MonsterEntry;
				return {
					slug: entry.slug,
					name: entry.name,
					meta: `CR ${m.challenge_rating ?? '?'} · ${m.type}${m.subtype ? ` (${m.subtype})` : ''}`,
					href: `/compendium/${active}/${entry.slug}`,
					homebrew: false
				};
			}
			if (active === 'spells') {
				const s = entry as unknown as SpellEntry;
				return {
					slug: entry.slug,
					name: entry.name,
					meta: `${s.level === 0 ? 'Cantrip' : `Level ${s.level}`} · ${s.school?.name ?? ''}`,
					href: `/compendium/${active}/${entry.slug}`,
					homebrew: false
				};
			}
			return {
				slug: entry.slug,
				name: entry.name,
				meta: (entry.desc ?? '').slice(0, 110),
				href: `/compendium/${active}/${entry.slug}`,
				homebrew: false
			};
		});
		const brew = homebrewRows();
		return searchItems([...brew, ...srdRows], query, {
			name: (r) => r.name,
			extra: (r) => r.meta
		});
	});

	function setCategory(key: CategoryKey) {
		active = key;
	}
</script>

<svelte:head>
	<title>Compendium - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Compendium</h1>
		<p class="sub">SRD 5.1 content (CC-BY-4.0) plus your homebrew. Search by name or text.</p>
	</div>
	<a class="btn btn-sm" href="/homebrew/editor?kind=monster">
		<Icon name="plus" size={16} /> New homebrew
	</a>
</div>

<div class="cat-strip" role="tablist" aria-label="Categories">
	{#each CATEGORIES as cat (cat.key)}
		<button
			role="tab"
			aria-selected={cat.key === active}
			class:on={cat.key === active}
			onclick={() => setCategory(cat.key)}>{cat.label}</button
		>
	{/each}
</div>

<div class="search-wrap">
	<Icon name="search" size={18} />
	<input
		class="input"
		type="search"
		placeholder="Search {activeConfig.label.toLowerCase()}…"
		bind:value={query}
	/>
</div>

<div style="margin-top: 1rem">
	{#if error}
		<div class="card"><p class="error">Could not load data: {error}</p></div>
	{:else if !data}
		<div class="grid cols-2" aria-busy="true">
			{#each Array(6) as _, i (i)}
				<div class="skeleton"></div>
			{/each}
		</div>
	{:else if rows.length === 0}
		<div class="empty">
			<div class="e-title">No matches for "{query}"</div>
			<p class="small" style="margin:0">Try a shorter search, or make your own:
				<a href="/homebrew/editor">homebrew editor</a>.</p>
		</div>
	{:else}
		<p class="muted small" style="margin-bottom:0.6rem">
			{rows.length} of {data.count + homebrewRows().length} {activeConfig.label.toLowerCase()}
			{homebrewRows().length ? `(incl. ${homebrewRows().length} homebrew)` : ''}
		</p>
		<div class="grid cols-2">
			{#each rows.slice(0, 200) as row (row.homebrew ? 'hb-' + row.slug : row.slug)}
				<a class="card entry-card" href={row.href}>
					<div class="row" style="justify-content: space-between; gap: 0.4rem">
						<strong class="entry-name">{row.name}</strong>
						{#if row.homebrew}<span class="badge badge-gold">homebrew</span>{/if}
					</div>
					<div class="muted small entry-meta">{row.meta}</div>
				</a>
			{/each}
		</div>
	{/if}
</div>

<p class="small faint" style="margin-top:1rem">
	Data: Open5e API, SRD 5.1 document. Attribution in the footer. Page shows the first 200 matches.
</p>

<style>
	.cat-strip {
		display: flex;
		gap: 0.4rem;
		overflow-x: auto;
		scrollbar-width: none;
		padding-bottom: 0.3rem;
		margin: 0.4rem 0 0.8rem;
	}
	.cat-strip::-webkit-scrollbar {
		display: none;
	}
	@media (max-width: 640px) {
		.cat-strip {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			overflow-x: visible;
		}
		.cat-strip button {
			padding: 0 0.45rem;
			font-size: 0.82rem;
		}
	}
	.cat-strip button {
		min-height: 44px;
		padding: 0 0.95rem;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		background: var(--panel);
		color: var(--muted);
		font-weight: 600;
		font-size: 0.9rem;
		white-space: nowrap;
	}
	.cat-strip button:hover {
		color: var(--text);
		border-color: var(--gold-soft);
	}
	.cat-strip button.on {
		background: var(--gold-faint);
		border-color: var(--gold-soft);
		color: var(--gold);
	}
	.search-wrap {
		position: relative;
	}
	.search-wrap :global(svg) {
		position: absolute;
		left: 0.85rem;
		top: 50%;
		transform: translateY(-50%);
		color: var(--faint);
		pointer-events: none;
	}
	.search-wrap input {
		padding-left: 2.5rem;
	}
	.entry-name {
		font-family: var(--font-display);
		font-size: 1.05rem;
	}
	.entry-meta {
		margin-top: 0.15rem;
	}
</style>