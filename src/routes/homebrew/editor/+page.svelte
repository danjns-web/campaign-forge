<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		CUSTOM_KINDS,
		emptyCreatureData,
		emptyItemData,
		newCustomEntry,
		validateCustom,
		type CustomCreatureData,
		type CustomItemData,
		type CustomKind
	} from '#lib/core/custom.ts';
	import { getCustom, saveCustom } from '#lib/stores/custom.svelte.ts';
	import { abilityModifier } from '#lib/core/character.ts';
	import Icon from '#lib/components/Icon.svelte';

	let kind = $state<CustomKind>('monster');
	let editingId = $state<string | null>(null);
	let name = $state('');
	let creature = $state<CustomCreatureData>(emptyCreatureData());
	let item = $state<CustomItemData>(emptyItemData());
	let issues = $state<string[]>([]);

	type AbilityField = 'strength' | 'dexterity' | 'constitution' | 'intelligence' | 'wisdom' | 'charisma';

	const ABILITY_ROWS: { field: AbilityField; label: string }[] = [
		{ field: 'strength', label: 'Strength' },
		{ field: 'dexterity', label: 'Dexterity' },
		{ field: 'constitution', label: 'Constitution' },
		{ field: 'intelligence', label: 'Intelligence' },
		{ field: 'wisdom', label: 'Wisdom' },
		{ field: 'charisma', label: 'Charisma' }
	];

	onMount(() => {
		const params = page.url.searchParams;
		const k = params.get('kind');
		if (k === 'monster' || k === 'npc' || k === 'item') kind = k;
		const editId = params.get('edit');
		if (editId) {
			const existing = getCustom(editId);
			if (existing) {
				editingId = existing.id;
				kind = existing.kind;
				name = existing.name;
				if (existing.kind === 'item') {
					item = JSON.parse(JSON.stringify(existing.data)) as CustomItemData;
				} else {
					// Store entries are reactive proxies; JSON gives the form a plain copy.
					creature = JSON.parse(JSON.stringify(existing.data)) as CustomCreatureData;
				}
			}
		}
	});

	function resetFor(k: CustomKind) {
		if ((name.trim() || creature.desc.trim() || item.desc.trim()) &&
			!confirm(`Switch to ${k}? The current form will be cleared.`)) {
			return;
		}
		kind = k;
		editingId = null;
		name = '';
		creature = emptyCreatureData();
		item = emptyItemData();
		issues = [];
	}

	function setNum(field: keyof CustomCreatureData, value: string, nullable = false): number | null {
		const v = value.trim();
		if (v === '') return nullable ? null : 10;
		const n = parseInt(v, 10);
		return Number.isFinite(n) ? n : (nullable ? null : 10);
	}

	function addAbilityRow() {
		creature.actions = [...creature.actions, { name: '', desc: '' }];
	}

	function removeAction(i: number) {
		creature.actions = creature.actions.filter((_, idx) => idx !== i);
	}

	function onSave() {
		const data = kind === 'item' ? item : creature;
		issues = validateCustom(kind, name, data);
		if (issues.length) return;
		const existing = editingId ? getCustom(editingId) : undefined;
		if (existing) {
			saveCustom({ ...existing, name: name.trim(), data, updatedAt: new Date().toISOString() });
		} else {
			saveCustom(newCustomEntry(kind, name, data));
		}
		goto('/homebrew');
	}
</script>

<svelte:head>
	<title>{editingId ? 'Edit' : 'New'} homebrew - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>{editingId ? 'Edit' : 'New'} {kind === 'npc' ? 'NPC' : kind}</h1>
		<p class="sub">SRD content stays read-only; this is your own content.</p>
	</div>
	<a class="btn btn-sm btn-ghost" href="/homebrew"><Icon name="back" size={15} /> Homebrew</a>
</div>

<div class="row" style="margin-bottom:1rem">
	<div class="seg" role="group" aria-label="Content kind">
		{#each CUSTOM_KINDS as k (k.key)}
			<button class:on={kind === k.key} aria-pressed={kind === k.key} onclick={() => resetFor(k.key)}>{k.label}</button>
		{/each}
	</div>
</div>

{#if issues.length}
	<div class="card" style="border-color: var(--crimson-soft)">
		<div class="sect" style="color:#e58a82">Fix these first</div>
		<ul style="margin:0; padding-left:1.2rem">
			{#each issues as issue (issue)}
				<li class="small error">{issue}</li>
			{/each}
		</ul>
	</div>
{/if}

<div class="card">
	<div class="sect">Basics</div>
	<label>
		Name
		<input class="input" type="text" bind:value={name} placeholder={kind === 'item' ? 'e.g. Wand of Webs' : 'e.g. Grummar the Bold'} />
	</label>
</div>

{#if kind === 'item'}
	<div class="card">
		<div class="sect">Item details</div>
		<div class="grid cols-2">
			<div>
				<label>
					Category
					<input class="input" type="text" bind:value={item.category} placeholder="e.g. weapon, wondrous item" />
				</label>
			</div>
			<div>
				<label>
					Rarity
					<input class="input" type="text" bind:value={item.rarity} placeholder="e.g. uncommon, legendary…" list="rarities" />
				</label>
				<datalist id="rarities">
					<option value="common"></option>
					<option value="uncommon"></option>
					<option value="rare"></option>
					<option value="very rare"></option>
					<option value="legendary"></option>
					<option value="artifact"></option>
				</datalist>
			</div>
		</div>
		<label class="check" style="margin-top:0.5rem">
			<input type="checkbox" bind:checked={item.attunement} /> Requires attunement
		</label>
		<label>
			Description
			<textarea rows="5" bind:value={item.desc} placeholder="What it does, how it works at the table…"></textarea>
		</label>
	</div>
{:else}
	<div class="card">
		<div class="sect">{kind === 'npc' ? 'NPC' : 'Monster'} basics</div>
		<div class="grid cols-2">
			<div>
				<label>
					{kind === 'npc' ? 'Type / role' : 'Type'}
					<input class="input" type="text" bind:value={creature.type}
						placeholder={kind === 'npc' ? 'e.g. humanoid (blacksmith)' : 'e.g. aberration'} />
				</label>
			</div>
			<div>
				<label>
					Subtype / tag <span class="faint">(optional)</span>
					<input class="input" type="text" bind:value={creature.subtype} placeholder="e.g. giant, goblinoid…" />
				</label>
			</div>
			<div>
				<label>
					Alignment
					<input class="input" type="text" bind:value={creature.alignment} placeholder="e.g. lawful evil" />
				</label>
			</div>
			<div>
				<label>
					Armor class
					<input class="input num" type="number" min="0" max="40"
						value={creature.armorClass ?? ''}
						oninput={(e) => (creature.armorClass = setNum('armorClass', (e.target as HTMLInputElement).value, true))} />
				</label>
			</div>
			<div>
				<label>
					Armor note <span class="faint">(optional)</span>
					<input class="input" type="text" bind:value={creature.armorDesc} placeholder="e.g. natural armor" />
				</label>
			</div>
			{#if kind === 'monster'}
				<div>
					<label>
						Challenge rating
						<input class="input" type="text" bind:value={creature.challengeRating} placeholder="e.g. 10, 1/4, 0" list="crs" />
					</label>
					<datalist id="crs">
						<option value="0"></option><option value="1/8"></option><option value="1/4"></option>
						<option value="1/2"></option><option value="1"></option><option value="2"></option>
						<option value="5"></option><option value="10"></option><option value="15"></option><option value="20"></option>
					</datalist>
				</div>
			{/if}
			<div>
				<label>
					Hit points
					<input class="input num" type="number" min="0"
						value={creature.hitPoints ?? ''}
						oninput={(e) => (creature.hitPoints = setNum('hitPoints', (e.target as HTMLInputElement).value, true))} />
				</label>
			</div>
			<div>
				<label>
					Hit dice <span class="faint">(optional)</span>
					<input class="input" type="text" bind:value={creature.hitDice} placeholder="e.g. 10d8+20" />
				</label>
			</div>
		</div>
	</div>

	<div class="card">
		<div class="sect">Abilities</div>
		<div class="grid cols-3">
			{#each ABILITY_ROWS as row (row.field)}
				<div class="ab-tile">
					<div class="ab-name">{row.label}</div>
					<input
						class="input ab-input num"
						type="number" min="1" max="30"
						value={creature[row.field] as number}
						aria-label={`${row.label} score`}
						oninput={(e) => (creature[row.field] = setNum(row.field, (e.target as HTMLInputElement).value) as number)}
					/>
					<span class="ab-mod num">{abilityModifier(creature[row.field] as number) >= 0 ? '+' : ''}{abilityModifier(creature[row.field] as number)}</span>
				</div>
			{/each}
		</div>
		<div class="grid cols-2" style="margin-top:0.7rem">
			<div>
				<label>
					Senses
					<input class="input" type="text" bind:value={creature.senses} placeholder="e.g. darkvision 60 ft., passive Perception 13" />
				</label>
			</div>
			<div>
				<label>
					Languages
					<input class="input" type="text" bind:value={creature.languages} placeholder="e.g. Common, Infernal" />
				</label>
			</div>
		</div>
	</div>

	<div class="card">
		<div class="row" style="justify-content: space-between">
			<div class="sect" style="flex:1">Actions</div>
			<button class="btn btn-sm btn-ghost" onclick={addAbilityRow}><Icon name="plus" size={15} /> Add action</button>
		</div>
		{#each creature.actions as action, i (i)}
			<div class="action-row">
				<input class="input" type="text" placeholder="Action name, e.g. Multiattack"
					bind:value={action.name} />
				<textarea rows="2" placeholder="What it does at the table…" bind:value={action.desc}></textarea>
				{#if creature.actions.length > 1}
					<button class="btn btn-sm btn-icon btn-danger" aria-label={`Remove action ${i + 1}`}
						onclick={() => removeAction(i)}>
						<Icon name="trash" size={15} />
					</button>
				{/if}
			</div>
		{/each}
	</div>

	<div class="card">
		<div class="sect">Description / lore</div>
		<label>
			<textarea rows="4" bind:value={creature.desc} placeholder="Appearance, behaviour, tactics…"></textarea>
		</label>
	</div>
{/if}

<div class="row">
	<button class="btn btn-primary" onclick={onSave}>
		<Icon name="check" size={17} /> {editingId ? 'Save changes' : `Create ${kind}`}
	</button>
	<a class="btn btn-ghost" href="/homebrew">Cancel</a>
</div>

<style>
	.ab-input {
		width: 4.5rem;
		min-height: 44px;
		text-align: center;
		font-size: 1.15rem;
		font-weight: 700;
		padding: 0.2rem;
		margin: 0.15rem 0 0.3rem;
	}
	.action-row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
		align-items: start;
		padding: 0.6rem 0;
		border-top: 1px solid var(--line);
	}
	.action-row input {
		grid-column: 1 / 2;
	}
	.action-row textarea {
		grid-column: 1 / 2;
	}
	.action-row button {
		grid-row: 1 / 3;
		grid-column: 2 / 3;
		align-self: center;
	}
	.action-row:first-of-type {
		border-top: none;
	}
</style>