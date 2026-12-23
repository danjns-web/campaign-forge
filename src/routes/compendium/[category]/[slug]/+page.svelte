<script lang="ts">
	import { page } from '$app/state';
	import {
		loadCategory,
		isCategoryKey,
		CATEGORIES,
		type GenericEntry,
		type SrdFile,
		type MonsterEntry,
		type SpellEntry
	} from '#lib/core/srd.ts';
	import { ABILITY_KEYS, ABILITY_LABELS, ABILITY_FIELD_NAMES, abilityModifier } from '#lib/core/character.ts';
	import { formatMod, type StatblockProps, type StatblockSection } from '#lib/core/custom.ts';
	import Statblock from '#lib/components/Statblock.svelte';
	import Icon from '#lib/components/Icon.svelte';

	let data = $state<SrdFile<GenericEntry> | null>(null);
	let error = $state('');

	const category = $derived(page.params.category);
	const slug = $derived(page.params.slug);

	$effect(() => {
		const cat = category;
		const sl = slug;
		data = null;
		error = '';
		if (!cat || !isCategoryKey(cat)) {
			error = 'Unknown category';
			return;
		}
		loadCategory(cat)
			.then((d) => {
				const found = d.results.find((r) => r.slug === sl) ?? null;
				if (!found) {
					error = 'Not found';
					return;
				}
				data = { ...d, results: [found] };
			})
			.catch((e) => {
				error = e instanceof Error ? e.message : String(e);
			});
	});

	const entry = $derived(data?.results[0] ?? null);
	const categoryConfig = $derived(CATEGORIES.find((c) => c.key === category));

	function asMonster(e: GenericEntry): MonsterEntry {
		return e as unknown as MonsterEntry;
	}
	function asSpell(e: GenericEntry): SpellEntry {
		return e as unknown as SpellEntry;
	}

	/** Build the parchment statblock props for an SRD monster. */
	const monsterProps = $derived.by((): StatblockProps | null => {
		if (category !== 'monsters' || !entry) return null;
		const m = asMonster(entry);
		const metaParts: string[] = [];
		if (m.type) metaParts.push(m.type);
		if (m.subtype) metaParts.push(`(${m.subtype})`);
		if (m.alignment) metaParts.push(m.alignment);

		const sections: StatblockSection[] = [];
		const special = (m as Record<string, unknown>).special_abilities;
		if (Array.isArray(special) && special.length) {
			sections.push({
				heading: 'Special Abilities',
				items: special
					.map((s) => s as { name?: string; desc?: string })
					.filter((s) => s?.desc)
					.map((s) => ({ name: s.name ?? '', text: s.desc ?? '' }))
			});
		}
		if (m.actions?.length) {
			sections.push({
				heading: 'Actions',
				items: m.actions.map((a) => ({ name: a.name, text: a.desc }))
			});
		}
		if (m.desc) {
			sections.push({ heading: 'Description', items: [{ name: '', text: m.desc }] });
		}

		return {
			name: m.name,
			metaLine: metaParts.join(' '),
			hpLine:
				m.hit_points !== null
					? `${m.hit_points}${m.hit_dice ? ` (${m.hit_dice})` : ''} hit points`
					: 'hit points unknown',
			acLine:
				m.armor_class !== null
					? `${m.armor_class}${m.armor_desc ? ` (${m.armor_desc})` : ''} armor class`
					: null,
			speedLine: null,
			custom: false,
			abilities: ABILITY_KEYS.map((k) => {
				const score = Number(m[ABILITY_FIELD_NAMES[k]]);
				return { key: k, label: ABILITY_LABELS[k], score, mod: abilityModifier(score) };
			}),
			senses: m.senses ?? '',
			languages: m.languages ?? '',
			sections
		};
	});

	function scalarFields(e: GenericEntry): [string, string][] {
		const skip = new Set([
			'slug',
			'name',
			'desc',
			'actions',
			'special_abilities',
			'school',
			'classes',
			'higher_level',
			'url',
			'document__slug',
			'document__title',
			'document__whitelist',
			'table'
		]);
		const out: [string, string][] = [];
		for (const [k, v] of Object.entries(e)) {
			if (skip.has(k) || v === null || v === '' || Array.isArray(v)) continue;
			if (typeof v === 'object') continue;
			out.push([k.replaceAll('_', ' '), String(v)]);
		}
		return out;
	}

	const genericFields = $derived(entry ? scalarFields(entry) : []);
</script>

<svelte:head>
	<title>{entry?.name ?? '…'} - Campaign Forge</title>
</svelte:head>

<p style="margin: 1rem 0 0.8rem">
	<a class="btn btn-sm btn-ghost" href="/compendium">
		<Icon name="back" size={16} /> Compendium
	</a>
</p>

{#if error}
	<div class="card">
		<p class="error">{error}</p>
		<p><a href="/compendium">Back to compendium</a></p>
	</div>
{:else if !entry}
	<div class="grid" aria-busy="true">
		<div class="skeleton" style="height:220px"></div>
		<div class="skeleton"></div>
	</div>
{:else}
	{#if monsterProps}
		<Statblock props={monsterProps} />
	{:else if category === 'spells'}
		{@const s = asSpell(entry)}
		<div class="card spell-card">
			<div class="row" style="justify-content: space-between; align-items: flex-start; gap: 0.6rem">
				<h1 style="margin:0">{s.name}</h1>
				<span class="badge badge-gold">{s.level === 0 ? 'Cantrip' : `Level ${s.level}`}</span>
			</div>
			<p class="muted small" style="margin:0.3rem 0 0.8rem">
				{#if s.school?.name}{s.school.name}{/if}
				{#if s.classes?.length} · {s.classes.join(', ')}{/if}
			</p>
			{#if s.desc}
				<div class="sect">Effect</div>
				<p>{s.desc}</p>
			{/if}
			{#if s.higher_level}
				<div class="sect" style="margin-top:0.9rem">At Higher Levels</div>
				<p>{s.higher_level}</p>
			{/if}
		</div>
	{:else}
		<div class="card">
			<h1 style="margin-bottom:0.2rem">{entry.name}</h1>
			<p class="muted small" style="margin:0 0 0.6rem">{categoryConfig?.singular ?? 'entry'} · SRD 5.1</p>
			{#if genericFields.length}
				<table>
					<tbody>
						{#each genericFields as [k, v] (k)}
							<tr><th>{k}</th><td>{v}</td></tr>
						{/each}
					</tbody>
				</table>
			{/if}
			{#if entry.desc}
				<div class="sect" style="margin-top:0.9rem">Description</div>
				<p style="white-space: pre-wrap">{entry.desc}</p>
			{/if}
		</div>
	{/if}
{/if}

<style>
	.spell-card h1 {
		font-size: 1.7rem;
	}
	.spell-card p {
		line-height: 1.6;
	}
</style>