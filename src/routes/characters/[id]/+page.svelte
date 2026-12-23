<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { getCharacter, saveCharacter, removeCharacter } from '#lib/stores/characters.svelte.ts';
	import { roll, type RollMode, type RollResult } from '#lib/core/dice.ts';
	import { listHistory, addHistory } from '#lib/stores/history.svelte.ts';
	import { loadCategory, type GenericEntry } from '#lib/core/srd.ts';
	import {
		ABILITY_KEYS,
		ABILITY_LABELS,
		computeCharacter,
		longRest,
		clampSlots,
		skillBonus,
		type Character,
		type SrdClassRecord
	} from '#lib/core/character.ts';
	import { parseClassTable, slotsAtLevel, SKILLS, type ClassTable } from '#lib/core/class-tables.ts';
	import Icon from '#lib/components/Icon.svelte';

	let character = $state<Character | null>(null);
	let missing = $state(false);
	let classTable = $state<ClassTable | null>(null);
	let srdEquipment = $state('');

	let rollMode = $state<RollMode>('normal');
	let sheetResult = $state<RollResult | null>(null);
	let sheetResultLabel = $state('');
	let sheetError = $state('');
	let history = $state<RollResult[]>([]);

	const SHEET_MODE_KEY = 'campaign-forge:sheet-roll-mode';

	onMount(() => {
		history = listHistory();
		try {
			const saved = localStorage.getItem(SHEET_MODE_KEY);
			if (saved === 'normal' || saved === 'advantage' || saved === 'disadvantage') {
				rollMode = saved;
			}
		} catch {
			// storage is optional; the selector still works for this visit
		}
	});

	function setRollMode(next: RollMode) {
		rollMode = next;
		try {
			localStorage.setItem(SHEET_MODE_KEY, next);
		} catch {
			// ignore storage failures
		}
	}

	function sheetRoll(label: string, modifier: number) {
		sheetError = '';
		try {
			const notation = modifier === 0
				? 'd20'
				: `d20${modifier > 0 ? '+' : ''}${modifier}`;
			const r = roll(notation, rollMode);
			sheetResult = r;
			sheetResultLabel = label;
			addHistory(r);
			history = listHistory();
		} catch (e) {
			sheetError = e instanceof Error ? e.message : String(e);
		}
	}

	$effect(() => {
		const id = page.params.id;
		if (!id) {
			character = null;
			missing = true;
			return;
		}
		character = getCharacter(id) ?? null;
		missing = !character;
	});

	const computed = $derived(character ? computeCharacter(character.draft) : null);
	const slotTotals = $derived(character ? slotsAtLevel(classTable, character.draft.level) : {});
	const isWarlock = $derived(classTable?.isWarlock === true);

	// load the class record (slot table + SRD equipment text) when known
	$effect(() => {
		const name = character?.draft.className;
		if (!name) return;
		loadCategory('classes')
			.then((d) => {
				const record = d.results.find((c) => c.name === name) as unknown as SrdClassRecord | undefined;
				if (!record) return;
				classTable = parseClassTable(record.table as string | undefined);
				srdEquipment = typeof record.equipment === 'string' ? record.equipment : '';
			})
			.catch(() => {
				// class data unavailable: sheet still works without slots/equipment text
			});
	});

	let pactSlotLevelVal = $state(0);
	$effect(() => {
		if (!character || !classTable?.isWarlock) return;
		let lv = character.draft.level;
		while (lv >= 1 && !classTable.pact[lv]) lv--;
		pactSlotLevelVal = lv >= 1 ? classTable.pact[lv].level : 0;
	});

	function persist() {
		if (!character) return;
		character.draft.slots = clampSlots(character.draft.slots, slotTotals);
		saveCharacter(character.draft, character.id);
	}

	function adjustSlot(levelKey: number, delta: number) {
		if (!character) return;
		const total = slotTotals[levelKey] ?? 0;
		const current = character.draft.slots[levelKey] ?? total;
		character.draft.slots = {
			...character.draft.slots,
			[levelKey]: Math.max(0, Math.min(total, current + delta))
		};
		persist();
	}

	function onLongRest() {
		if (!character) return;
		character.draft.slots = longRest(character.draft.slots, slotTotals);
		persist();
	}

	function onDelete(c: Character) {
		if (confirm(`Delete ${c.draft.name || 'this character'}?`)) {
			removeCharacter(c.id);
			goto('/characters');
		}
	}
</script>

<svelte:head>
	<title>{character?.draft.name ?? 'Character'} - Campaign Forge</title>
</svelte:head>

{#if missing}
	<div class="card">
		<p class="error">Character not found on this device.</p>
		<p><a href="/characters">Back to characters</a></p>
	</div>
{:else if character && computed}
	{@const c = character}
	<div class="sheet-head">
		<div>
			<h1 style="margin:0">{character.draft.name || 'Unnamed'}</h1>
			<p class="muted" style="margin:0.2rem 0 0">
				Level {character.draft.level} {character.draft.className}
				{#if character.draft.raceName}· {character.draft.raceName}{/if}
			</p>
		</div>
		<div class="row">
			<button class="btn btn-sm" onclick={() => goto(`/characters/new?edit=${c.id}`)}>
				<Icon name="pencil" size={15} /> Edit
			</button>
			<button class="btn btn-sm btn-danger" aria-label={`Delete ${character.draft.name || 'character'}`} onclick={() => onDelete(c)}>
				<Icon name="trash" size={15} />
			</button>
		</div>
	</div>

	<div class="card sheet-roller">
		<div class="row roller-heading">
			<div class="sect" style="flex:1">Roll from your sheet</div>
			<button class="btn btn-primary btn-sm" onclick={() => sheetRoll('Manual d20', 0)}>
				<Icon name="d20" size={16} /> Roll d20
			</button>
		</div>
		<div class="seg sheet-mode" role="group" aria-label="Sheet roll mode">
			<button class:on={rollMode === 'normal'} aria-pressed={rollMode === 'normal'} onclick={() => setRollMode('normal')}>Normal</button>
			<button class:on={rollMode === 'advantage'} aria-pressed={rollMode === 'advantage'} onclick={() => setRollMode('advantage')}>Advantage</button>
			<button class:on={rollMode === 'disadvantage'} aria-pressed={rollMode === 'disadvantage'} onclick={() => setRollMode('disadvantage')}>Disadvantage</button>
		</div>
		<p class="field-hint">Click any modifier below to roll it without leaving your sheet.</p>

		{#if sheetError}
			<p class="error">{sheetError}</p>
		{/if}
		{#if sheetResult}
			<div class="sheet-result" aria-live="polite">
				<div class="sheet-result-ring num">{sheetResult.total}</div>
				<div>
					<strong>{sheetResultLabel}</strong>
					<p class="small muted" style="margin:0.2rem 0 0">
						{sheetResult.notation}
						{#if sheetResult.mode !== 'normal'} · {sheetResult.mode}{/if}
						· rolled [{sheetResult.rolls.join(', ')}]
						{#if sheetResult.mode !== 'normal'}→ kept {sheetResult.kept.join(', ')}{/if}
					</p>
				</div>
			</div>
		{/if}

		<div class="sheet-history">
			<div class="row" style="justify-content: space-between">
				<span class="small gold">Recent local rolls</span>
				<a class="small gold" href="/dice">Full roller</a>
			</div>
			{#if history.length === 0}
				<p class="small muted" style="margin:0.3rem 0 0">No rolls yet on this device.</p>
			{:else}
				<ul class="recent-list">
					{#each history.slice(0, 5) as r, i (i)}
						<li>
							<span class="num gold">{r.total}</span>
							<span class="num">{r.notation} [{r.rolls.join(',')}]</span>
							<span class="muted">{r.mode === 'normal' ? 'normal' : r.mode}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>

	<div class="card">
		<div class="sect">Abilities</div>
		<div class="ab-tiles">
			{#each ABILITY_KEYS as k (k)}
				<div class="ab-tile">
					<div class="ab-name">{ABILITY_LABELS[k]}</div>
					<div class="ab-score num">{character.draft.scores[k]}</div>
					<button
						class="ab-mod num"
						aria-label={`Roll ${ABILITY_LABELS[k]} ability check`}
						onclick={() => sheetRoll(`${ABILITY_LABELS[k]} ability check`, computed.modifiers[k])}
					>
						{computed.modifiers[k] >= 0 ? '+' : ''}{computed.modifiers[k]}
					</button>
				</div>
			{/each}
		</div>
	</div>

	<div class="card">
		<div class="sect">Combat</div>
		<div class="stat-grid">
			<div class="stat"><span class="stat-label">Armor class</span><span class="stat-value num">{character.draft.armorClass ?? '—'}</span></div>
			<div class="stat"><span class="stat-label">Max HP</span><span class="stat-value num">{character.draft.classInfo ? computed.maxHp : '—'}</span></div>
			<div class="stat"><span class="stat-label">Speed</span><span class="stat-value num">{character.draft.speed ? `${character.draft.speed} ft` : '—'}</span></div>
			<div class="stat"><span class="stat-label">Proficiency</span><span class="stat-value num gold">+{computed.proficiency}</span></div>
			<div class="stat">
				<span class="stat-label">Initiative</span>
				<button
					class="stat-value num initiative-roll"
					aria-label="Roll initiative"
					onclick={() => sheetRoll('Initiative', computed.modifiers.dex)}
				>
					{computed.modifiers.dex >= 0 ? '+' : ''}{computed.modifiers.dex}
				</button>
			</div>
			<div class="stat"><span class="stat-label">Passive Perception</span><span class="stat-value num">{10 + computed.modifiers.wis}</span></div>
		</div>
		<div class="save-list" aria-label="Saving throws">
			{#each ABILITY_KEYS as k (k)}
				{@const proficient = computed.savingThrowProficiencies.includes(k)}
				{@const bonus = computed.modifiers[k] + (proficient ? computed.proficiency : 0)}
				<button
					class="save-row"
					aria-label={`Roll ${ABILITY_LABELS[k]} saving throw`}
					onclick={() => sheetRoll(`${ABILITY_LABELS[k]} saving throw`, bonus)}
				>
					<span class="save-name">
						{ABILITY_LABELS[k]}
						{#if proficient}<span class="save-star gold" title="Class saving throw proficiency"><Icon name="star" size={13} /></span>{/if}
					</span>
					<span class="save-bonus num">{bonus >= 0 ? '+' : ''}{bonus}</span>
				</button>
			{/each}
		</div>
		<p class="field-hint">★ marks class saving throw proficiencies from the SRD class record.</p>
	</div>

	<div class="card">
		<div class="sect">Skills</div>
		<div class="skill-list">
			{#each SKILLS as s (s.name)}
				{@const prof = character.draft.skillProficiencies.includes(s.name)}
				{@const bonus = skillBonus(character.draft.scores, computed.modifiers, computed.proficiency, s.name, prof)}
				<button
					class="skill-row"
					class:prof
					aria-label={`Roll ${s.name} check`}
					onclick={() => sheetRoll(`${s.name} check`, bonus)}
				>
					<span class="skill-bonus num">{bonus >= 0 ? '+' : ''}{bonus}</span>
					<span class="skill-name">{s.name}</span>
					{#if prof}<span class="skill-star gold"><Icon name="star" size={13} /></span>{/if}
				</button>
			{/each}
		</div>
		<p class="field-hint">
			{character.draft.skillProficiencies.length
				? `★ = proficient (chosen at build time; edit the character to change).`
				: 'No skill proficiencies chosen yet.'}
		</p>
	</div>

	{#if Object.keys(slotTotals).length > 0}
		<div class="card">
			<div class="row" style="justify-content: space-between">
				<div class="sect" style="flex:1">Spell slots</div>
				<button class="btn btn-sm btn-ghost" onclick={onLongRest}>
					<Icon name="moon" size={15} /> Long rest
				</button>
			</div>
			{#if isWarlock}
				<div class="slot-row">
					<span class="slot-label">Pact Magic (level {pactSlotLevelVal})</span>
					<span class="stepper">
						<button class="step" aria-label="Fewer pact slots" onclick={() => adjustSlot(1, -1)}
							disabled={(character.draft.slots[1] ?? (slotTotals[1] ?? 0)) <= 0}>−</button>
						<span class="step-count num">{character.draft.slots[1] ?? (slotTotals[1] ?? 0)} / {slotTotals[1] ?? 0}</span>
						<button class="step" aria-label="More pact slots" onclick={() => adjustSlot(1, 1)}
							disabled={(character.draft.slots[1] ?? (slotTotals[1] ?? 0)) >= (slotTotals[1] ?? 0)}>+</button>
					</span>
				</div>
			{:else}
				{#each Object.entries(slotTotals) as [lvl, total] (lvl)}
					<div class="slot-row">
						<span class="slot-label">Level {lvl}</span>
						<span class="stepper">
							<button class="step" aria-label={`Fewer level ${lvl} slots`} onclick={() => adjustSlot(Number(lvl), -1)}
								disabled={(character.draft.slots[Number(lvl)] ?? total) <= 0}>−</button>
							<span class="step-count num">{character.draft.slots[Number(lvl)] ?? total} / {total}</span>
							<button class="step" aria-label={`More level ${lvl} slots`} onclick={() => adjustSlot(Number(lvl), 1)}
								disabled={(character.draft.slots[Number(lvl)] ?? total) >= total}>+</button>
						</span>
					</div>
				{/each}
			{/if}
			<p class="field-hint">Slot table from the SRD class record. Spend and restore here; long rest resets everything.</p>
		</div>
	{/if}

	<div class="card">
		<div class="sect">Equipment</div>
		{#if character.draft.equipment.length}
			<table>
				<tbody>
					{#each character.draft.equipment as item (item.name)}
						<tr>
							<td style="width:3.5rem" class="num muted">{item.qty}×</td>
							<td>{item.name || '—'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<p class="muted small">Nothing listed yet. Add gear while editing the character.</p>
		{/if}
		{#if srdEquipment}
			<details style="margin-top:0.6rem">
				<summary class="small gold" style="cursor:pointer">SRD starting equipment for {character.draft.className}</summary>
				<p class="small muted" style="white-space: pre-wrap; margin-top:0.5rem">{srdEquipment}</p>
			</details>
		{/if}
	</div>

	{#if character.draft.notes}
		<div class="card">
			<div class="sect">Notes</div>
			<p class="small" style="white-space: pre-wrap; margin:0">{character.draft.notes}</p>
		</div>
	{/if}

	<div class="row">
		<a class="btn btn-sm btn-ghost" href="/characters"><Icon name="back" size={15} /> Back to list</a>
	</div>

	<p class="faint small">Created {new Date(character.createdAt).toLocaleString()}.</p>
{:else}
	<div class="grid" aria-busy="true">
		<div class="skeleton" style="height:120px"></div>
		<div class="skeleton"></div>
	</div>
{/if}

<style>
	.sheet-roller {
		border-color: var(--gold-soft);
	}
	@media (max-width: 479px) {
		.sheet-mode {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			width: 100%;
		}
		.sheet-mode button {
			padding: 0 0.35rem;
		}
	}
	.roller-heading {
		margin-bottom: 0.65rem;
	}
	.sheet-result {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		margin-top: 0.8rem;
		padding: 0.65rem;
		border: 1px solid var(--gold-soft);
		border-radius: var(--radius-sm);
		background: var(--gold-faint);
	}
	.sheet-result-ring {
		width: 64px;
		height: 64px;
		flex: 0 0 64px;
		border-radius: 50%;
		border: 2px solid var(--gold-soft);
		background: var(--panel-2);
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-size: 2rem;
		font-weight: 700;
		color: var(--gold-bright);
	}
	.sheet-history {
		margin-top: 0.8rem;
		padding-top: 0.65rem;
		border-top: 1px solid var(--line);
	}
	.recent-list {
		list-style: none;
		padding: 0;
		margin: 0.45rem 0 0;
		display: grid;
		gap: 0.25rem;
	}
	.recent-list li {
		display: grid;
		grid-template-columns: 2.5rem minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.8rem;
	}
	.ab-mod {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		cursor: pointer;
	}
	.ab-mod:hover {
		background: var(--panel-3);
		border-color: var(--gold);
	}
	.initiative-roll {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		border: none;
		background: transparent;
		color: var(--text);
		cursor: pointer;
		text-align: left;
	}
	.initiative-roll:hover {
		color: var(--gold-bright);
	}
	.save-list {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
		margin-top: 0.7rem;
	}
	.save-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 44px;
		padding: 0.35rem 0.55rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--panel-2);
		color: var(--text);
		text-align: left;
		cursor: pointer;
	}
	.save-row:hover {
		border-color: var(--gold-soft);
		background: var(--panel-3);
	}
	.save-name {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		flex: 1;
	}
	.save-star {
		display: inline-flex;
	}
	.save-bonus {
		color: var(--gold);
		font-weight: 700;
		min-width: 2.2rem;
		text-align: right;
	}
	@media (max-width: 479px) {
		.save-list {
			grid-template-columns: 1fr;
		}
		.recent-list li {
			grid-template-columns: 2.2rem minmax(0, 1fr);
		}
		.recent-list li .muted {
			grid-column: 2;
		}
	}
	.sheet-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		margin: 1.4rem 0 1.1rem;
	}
	.stat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.6rem;
	}
	@media (max-width: 639px) {
		.stat-grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}
	.stat {
		background: var(--panel-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.5rem 0.7rem;
		display: flex;
		flex-direction: column;
	}
	.stat-label {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--muted);
		font-weight: 700;
	}
	.stat-value {
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 700;
	}
	.skill-list {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0.15rem;
	}
	@media (min-width: 560px) {
		.skill-list {
			grid-template-columns: 1fr 1fr;
			gap: 0.15rem 1.2rem;
		}
	}
	.skill-row {
		display: flex;
		align-items: center;
		min-height: 44px;
		gap: 0.5rem;
		padding: 0.28rem 0.45rem;
		border-radius: 7px;
		font-size: 0.95rem;
	}
	.skill-row.prof {
		background: var(--gold-faint);
	}
	.skill-bonus {
		min-width: 2.6rem;
		font-weight: 700;
		color: var(--gold);
	}
	.skill-name {
		flex: 1;
	}
	.slot-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 0.35rem 0;
		border-bottom: 1px solid var(--line);
	}
	.slot-row:last-of-type {
		border-bottom: none;
	}
	.slot-label {
		font-weight: 600;
	}
</style>