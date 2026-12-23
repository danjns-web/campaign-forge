<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { getCampaign, updateCampaign, type Campaign } from '#lib/stores/campaigns.svelte.ts';
	import { listCharacters } from '#lib/stores/characters.svelte.ts';
	import { listCustom } from '#lib/stores/custom.svelte.ts';
	import { loadCategory, type GenericEntry, type MonsterEntry } from '#lib/core/srd.ts';
	import { searchItems } from '#lib/core/search.ts';
	import {
		rollInitiatives,
		nextTurn,
		prevTurn,
		activeCombatant,
		applyDamage,
		applyHealing,
		isDown,
		addCombatant,
		removeCombatant,
		manualCombatant,
		type Encounter,
		type Combatant
	} from '#lib/core/combat.ts';
	import { computeCharacter, type AbilityKey } from '#lib/core/character.ts';
	import type { CustomCreatureData } from '#lib/core/custom.ts';
	import Icon from '#lib/components/Icon.svelte';

	const DEX_FIELD: Record<AbilityKey, string> = {
		str: 'strength',
		dex: 'dexterity',
		con: 'constitution',
		int: 'intelligence',
		wis: 'wisdom',
		cha: 'charisma'
	};

	let campaign = $state<Campaign | null>(null);
	let encounter = $state<Encounter | null>(null);
	let monsters = $state<GenericEntry[]>([]);
	let conditions = $state<string[]>([]);
	let monsterQuery = $state('');
	let addTab = $state<'characters' | 'monsters' | 'homebrew' | 'manual'>('characters');
	let manualName = $state('');
	let manualHp = $state('');
	let manualAc = $state('');
	let conditionPick = $state('');

	let characters = $state(listCharacters());
	let homebrew = $state(listCustom().filter((e) => e.kind !== 'item'));

	$effect(() => {
		const cid = page.params.id;
		const eid = page.params.eid;
		campaign = cid ? (getCampaign(cid) ?? null) : null;
		encounter = campaign?.encounters.find((e) => e.id === eid) ?? null;
		characters = listCharacters();
		homebrew = listCustom().filter((e) => e.kind !== 'item');
	});

	$effect(() => {
		loadCategory('monsters')
			.then((d) => (monsters = d.results))
			.catch(() => {});
		loadCategory('conditions')
			.then((d) => (conditions = d.results.map((r) => r.name)))
			.catch(() => {});
	});

	const active = $derived(encounter ? activeCombatant(encounter) : null);
	const partyCharacters = $derived.by(() => {
		const camp = campaign;
		if (!camp) return characters;
		const inParty = characters.filter((c) => camp.characterIds.includes(c.id));
		return inParty.length ? inParty : characters;
	});

	const monsterHits = $derived(
		searchItems(monsters, monsterQuery, { name: (m) => m.name, limit: 12 })
	);

	function persistEncounter(fn: (e: Encounter) => Encounter) {
		const camp = campaign;
		const enc = encounter;
		if (!camp || !enc) return;
		const updated = updateCampaign(camp.id, (c) => ({
			...c,
			encounters: c.encounters.map((e) => (e.id === enc.id ? fn(e) : e))
		}));
		campaign = updated ?? null;
		encounter = campaign?.encounters.find((e) => e.id === enc.id) ?? null;
	}

	function onRollInitiative() {
		persistEncounter((e) => rollInitiatives(e));
	}

	function dmg(c: Combatant, amount: number, heal = false) {
		persistEncounter((e) => ({
			...e,
			combatants: e.combatants.map((x) => (x.id === c.id ? (heal ? applyHealing(x, amount) : applyDamage(x, amount)) : x))
		}));
	}

	function toggleCondition(c: Combatant, cond: string) {
		persistEncounter((e) => ({
			...e,
			combatants: e.combatants.map((x) =>
				x.id === c.id
					? {
							...x,
							conditions: x.conditions.includes(cond)
								? x.conditions.filter((k) => k !== cond)
								: [...x.conditions, cond]
						}
					: x
			)
		}));
	}

	function addConditionTo(c: Combatant, event: Event) {
		const select = event.currentTarget as HTMLSelectElement;
		const cond = select.value;
		if (!cond) return;
		toggleCondition(c, cond);
		conditionPick = '';
		select.value = '';
	}

	function dexModFrom(scores: Record<string, number>): number {
		const v = Number(scores.dexterity ?? 10);
		return Math.floor((v - 10) / 2);
	}

	function addCharacterCombatant(charId: string) {
		const c = characters.find((x) => x.id === charId);
		if (!c || !encounter) return;
		if (encounter.combatants.some((x) => x.source === 'character' && x.refId === charId)) return;
		const comp = computeCharacter(c.draft);
		const combatant: Combatant = {
			id: crypto.randomUUID(),
			name: c.draft.name || 'Unnamed',
			initiative: 0,
			initiativeMod: comp.modifiers.dex,
			hp: comp.maxHp > 0 ? { current: comp.maxHp, max: comp.maxHp } : null,
			ac: c.draft.armorClass,
			conditions: [],
			source: 'character',
			refId: c.id
		};
		persistEncounter((e) => addCombatant(e, combatant));
	}

	function addMonsterCombatant(slug: string) {
		const m = monsters.find((x) => x.slug === slug) as unknown as MonsterEntry | undefined;
		if (!m || !encounter) return;
		const dex = dexModFrom({
			strength: m.strength, dexterity: m.dexterity, constitution: m.constitution,
			intelligence: m.intelligence, wisdom: m.wisdom, charisma: m.charisma
		});
		const combatant: Combatant = {
			id: crypto.randomUUID(),
			name: m.name,
			initiative: 0,
			initiativeMod: dex,
			hp: m.hit_points !== null ? { current: m.hit_points, max: m.hit_points } : null,
			ac: m.armor_class,
			conditions: [],
			source: 'monster',
			refId: m.slug
		};
		persistEncounter((e) => addCombatant(e, combatant));
	}

	function addHomebrewCombatant(entryId: string) {
		const e = homebrew.find((x) => x.id === entryId);
		if (!e || !encounter) return;
		const d = e.data as CustomCreatureData;
		const combatant: Combatant = {
			id: crypto.randomUUID(),
			name: e.name,
			initiative: 0,
			initiativeMod: dexModFrom({
				strength: d.strength, dexterity: d.dexterity, constitution: d.constitution,
				intelligence: d.intelligence, wisdom: d.wisdom, charisma: d.charisma
			}),
			hp: d.hitPoints !== null ? { current: d.hitPoints, max: d.hitPoints } : null,
			ac: d.armorClass,
			conditions: [],
			source: 'custom',
			refId: e.id
		};
		persistEncounter((e2) => addCombatant(e2, combatant));
	}

	function addManual() {
		const hpText = String(manualHp ?? '').trim();
		const acText = String(manualAc ?? '').trim();
		const hp = hpText === '' ? null : parseInt(hpText, 10);
		const ac = acText === '' ? null : parseInt(acText, 10);
		if (!manualName.trim()) return;
		const c = manualCombatant(manualName, Number.isFinite(hp as number) ? (hp as number) : null, Number.isFinite(ac as number) ? (ac as number) : null);
		persistEncounter((e) => addCombatant(e, c));
		manualName = '';
		manualHp = '';
		manualAc = '';
	}

	function hpClass(c: Combatant): string {
		if (!c.hp) return '';
		const pct = c.hp.max > 0 ? c.hp.current / c.hp.max : 0;
		if (pct <= 0.25) return 'low';
		if (pct <= 0.5) return 'mid';
		return '';
	}

	function hpPct(c: Combatant): number {
		if (!c.hp || c.hp.max <= 0) return 0;
		return Math.max(0, Math.min(1, c.hp.current / c.hp.max));
	}
</script>

<svelte:head>
	<title>{encounter?.name ?? 'Combat'} - Campaign Forge</title>
</svelte:head>

<p style="margin: 1rem 0 0.8rem">
	<a class="btn btn-sm btn-ghost" href="/campaigns/{page.params.id}">
		<Icon name="back" size={15} /> {campaign?.name ?? 'Campaign'}
	</a>
</p>

{#if !campaign}
	<div class="card"><p class="error">Campaign not found.</p></div>
{:else if !encounter}
	<div class="card"><p class="error">Encounter not found. <a href="/campaigns/{page.params.id}">Back to campaign</a>.</p></div>
{:else}
	<div class="page-head" style="margin-top:0.3rem">
		<div>
			<h1 style="margin:0">{encounter.name}</h1>
			<p class="sub num">Round {encounter.round} · {encounter.combatants.length} in initiative</p>
		</div>
		<div class="row">
			<button class="btn" onclick={() => persistEncounter(prevTurn)} disabled={encounter.combatants.length === 0}>
				‹ Prev
			</button>
			<button class="btn btn-primary" onclick={() => persistEncounter(nextTurn)} disabled={encounter.combatants.length === 0}>
				Next turn ›
			</button>
		</div>
	</div>

	{#if encounter.combatants.length === 0}
		<div class="empty">
			<div class="e-title">Nobody in initiative</div>
			<p class="small" style="margin:0 0 0.8rem">Add combatants below, then roll initiative.</p>
		</div>
	{:else}
		<div class="row" style="margin-bottom:0.8rem">
			<button class="btn btn-sm" onclick={onRollInitiative}>
				<Icon name="d20" size={16} /> Roll initiative
			</button>
			{#if active}
				<span class="badge badge-gold">Now: {active.name}</span>
			{/if}
		</div>
	{/if}

	{#each encounter.combatants as c (c.id)}
		<div class="combat-row" class:active={active?.id === c.id} class:dead={isDown(c)}>
			<div class="init-badge num">{c.initiative || '–'}</div>
			<div style="min-width:0">
				<div class="row" style="gap:0.4rem">
					<strong style="font-family:var(--font-display); font-size:1.05rem">{c.name}</strong>
					{#if c.source !== 'manual'}<span class="badge">{c.source}</span>{/if}
					{#if c.ac !== null}<span class="badge num">AC {c.ac}</span>{/if}
					{#if isDown(c)}<span class="badge badge-crimson">down</span>{/if}
				</div>
				{#if c.conditions.length}
					<div class="row" style="gap:0.3rem; margin-top:0.3rem">
						{#each c.conditions as cond (cond)}
							<button class="badge badge-crimson" style="cursor:pointer" title="Remove {cond}"
								onclick={() => toggleCondition(c, cond)}>{cond} ×</button>
						{/each}
					</div>
				{/if}
				{#if c.hp}
					<div class="row" style="gap:0.5rem; margin-top:0.35rem">
						<div class="hpbar {hpClass(c)}" style="flex:1">
							<span style:transform="scaleX({hpPct(c)})"></span>
						</div>
						<span class="small num muted">{c.hp.current} / {c.hp.max}</span>
					</div>
				{/if}
			</div>
			<div class="c-controls row" style="justify-content:flex-end">
				{#if c.hp}
					<button class="btn btn-sm" onclick={() => dmg(c, 5)}>−5</button>
					<button class="btn btn-sm" onclick={() => dmg(c, 1)}>−1</button>
					<button class="btn btn-sm" onclick={() => dmg(c, 1, true)}>+1</button>
					<button class="btn btn-sm" onclick={() => dmg(c, 5, true)}>+5</button>
				{/if}
				{#if conditions.length}
					<select class="cond-select" aria-label={`Add condition to ${c.name}`}
						bind:value={conditionPick} onchange={(e) => addConditionTo(c, e)}>
						<option value="">+ condition</option>
						{#each conditions as cond (cond)}
							<option value={cond}>{cond}</option>
						{/each}
					</select>
				{/if}
				<button class="btn btn-sm btn-icon btn-danger" aria-label={`Remove ${c.name}`}
					onclick={() => persistEncounter((e) => removeCombatant(e, c.id))}>
					<Icon name="x" size={15} />
				</button>
			</div>
		</div>
	{/each}

	<div class="card" style="margin-top:1rem">
		<div class="sect">Add combatants</div>
		<div class="seg" role="group" aria-label="Add source" style="margin-bottom:0.8rem">
			<button class:on={addTab === 'characters'} aria-pressed={addTab === 'characters'} onclick={() => (addTab = 'characters')}>Party</button>
			<button class:on={addTab === 'monsters'} aria-pressed={addTab === 'monsters'} onclick={() => (addTab = 'monsters')}>SRD monsters</button>
			<button class:on={addTab === 'homebrew'} aria-pressed={addTab === 'homebrew'} onclick={() => (addTab = 'homebrew')}>Homebrew</button>
			<button class:on={addTab === 'manual'} aria-pressed={addTab === 'manual'} onclick={() => (addTab = 'manual')}>Manual</button>
		</div>

		{#if addTab === 'characters'}
			{#if partyCharacters.length === 0}
				<p class="muted small">No characters on this device. <a href="/characters/new">Build one</a>.</p>
			{:else}
				{#each partyCharacters as c (c.id)}
					{@const inFight = encounter.combatants.some((x) => x.source === 'character' && x.refId === c.id)}
					<div class="add-row">
						<span style="flex:1">{c.draft.name || 'Unnamed'} <span class="faint small">lv {c.draft.level} {c.draft.className}</span></span>
						<button class="btn btn-sm" disabled={inFight} onclick={() => addCharacterCombatant(c.id)}>
							{inFight ? 'in combat' : 'Add'}
						</button>
					</div>
				{/each}
			{/if}
		{:else if addTab === 'monsters'}
			<input class="input" type="search" placeholder="Search SRD monsters…" bind:value={monsterQuery} />
			<div style="margin-top:0.5rem">
				{#each monsterHits as m (m.slug)}
					{@const inFight = encounter.combatants.some((x) => x.source === 'monster' && x.refId === m.slug)}
					<div class="add-row">
						<span style="flex:1">{m.name} <span class="faint small">CR {m.challenge_rating ?? '?'}</span></span>
						<button class="btn btn-sm" disabled={inFight} onclick={() => addMonsterCombatant(m.slug)}>
							{inFight ? 'in combat' : 'Add'}
						</button>
					</div>
				{/each}
				{#if monsterHits.length === 0}
					<p class="muted small">No monsters match "{monsterQuery}".</p>
				{/if}
			</div>
		{:else if addTab === 'homebrew'}
			{#if homebrew.length === 0}
				<p class="muted small">No homebrew monsters or NPCs yet. <a href="/homebrew/editor?kind=monster">Create one</a>.</p>
			{:else}
				{#each homebrew as e (e.id)}
					{@const inFight = encounter.combatants.some((x) => x.source === 'custom' && x.refId === e.id)}
					<div class="add-row">
						<span style="flex:1">{e.name} <span class="faint small">{e.kind}</span></span>
						<button class="btn btn-sm" disabled={inFight} onclick={() => addHomebrewCombatant(e.id)}>
							{inFight ? 'in combat' : 'Add'}
						</button>
					</div>
				{/each}
			{/if}
		{:else}
			<div class="row">
				<input class="input" type="text" placeholder="Name" bind:value={manualName} style="flex:2; min-width:8rem" />
				<input class="input num" type="number" placeholder="HP" bind:value={manualHp} style="width:6rem" aria-label="Hit points" />
				<input class="input num" type="number" placeholder="AC" bind:value={manualAc} style="width:6rem" aria-label="Armor class" />
				<button class="btn btn-sm" onclick={addManual} disabled={!manualName.trim()}>Add</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.add-row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.4rem 0;
		border-top: 1px solid var(--line);
	}
	.add-row:first-of-type {
		border-top: none;
	}
	.cond-select {
		width: auto;
		min-height: 44px;
		font-size: 0.85rem;
		padding: 0 1.8rem 0 0.6rem;
	}
</style>