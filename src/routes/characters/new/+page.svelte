<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		loadCategory,
		type GenericEntry,
		type RaceEntry
	} from '#lib/core/srd.ts';
	import {
		ABILITY_KEYS,
		ABILITY_LABELS,
		abilityModifier,
		toAbilityKey,
		classInfoFromSrd,
		computeCharacter,
		normalizeDraft,
		growSlots,
		type AbilityKey,
		type CharacterDraft,
		type SrdClassRecord
	} from '#lib/core/character.ts';
	import { parseClassTable, parseSkillChoices, slotsAtLevel, type ClassTable, type SkillChoice } from '#lib/core/class-tables.ts';
	import { getCharacter, saveCharacter } from '#lib/stores/characters.svelte.ts';
	import { STANDARD_ARRAY, rollAbilityScore } from '#lib/core/dice.ts';
	import { getInviteCode } from '#lib/stores/settings.svelte.ts';
	import { pushCharacter } from '#lib/sync.ts';
	import Icon from '#lib/components/Icon.svelte';

	let classes = $state<GenericEntry[]>([]);
	let races = $state<GenericEntry[]>([]);
	let loadError = $state('');

	let editingId = $state<string | null>(null);
	let savedFlag = $state('');

	const draft = $state<CharacterDraft>(normalizeDraft({}));

	const computed = $derived(computeCharacter(draft));

	// class table + skill choices for the selected class
	let classTable = $state<ClassTable | null>(null);
	let skillChoice = $state<SkillChoice>({ count: 0, options: [] });

	const slotTotals = $derived(slotsAtLevel(classTable, draft.level));
	const pactLevel = $derived(classTable?.isWarlock ? pactLevelOf(classTable, draft.level) : 0);

	function pactLevelOf(t: ClassTable, level: number): number {
		let lv = level;
		while (lv >= 1 && !t.pact[lv]) lv--;
		return lv >= 1 ? t.pact[lv].level : 0;
	}

	const rolledLevels = $derived(
		Object.keys(draft.hpRolls).map(Number).filter((lv) => lv <= draft.level)
	);
	const isCaster = $derived(Object.keys(slotTotals).length > 0);
	const raceAsiText = $derived.by(() => {
		const record = races.find((r) => r.name === draft.raceName) as RaceEntry | undefined;
		return (record?.asi ?? []).map((a) => `+${a.value} ${a.attributes.join(' / ')}`).join(', ');
	});
	const spellcastingLabel = $derived.by(() => {
		const raw = computed.spellcastingAbility;
		if (!raw) return null;
		const key = toAbilityKey(raw);
		return key ? ABILITY_LABELS[key] : raw;
	});

	onMount(async () => {
		try {
			const [classFile, raceFile] = await Promise.all([
				loadCategory('classes'),
				loadCategory('races')
			]);
			classes = classFile.results;
			races = raceFile.results;
		} catch (e) {
			loadError = e instanceof Error ? e.message : String(e);
			return;
		}

		const editId = page.url.searchParams.get('edit');
		if (editId) {
			const existing = getCharacter(editId);
			if (existing) {
				editingId = existing.id;
				// Reactive store entries cannot be structuredClone'd; use a plain JSON copy.
				Object.assign(draft, normalizeDraft(JSON.parse(JSON.stringify(existing.draft))));
				applyClassSidegrades(draft.className);
			}
		}
	});

	function classRecord(name: string): SrdClassRecord | null {
		const hit = classes.find((c) => c.name === name);
		return hit ? (hit as unknown as SrdClassRecord) : null;
	}

	/** Recompute table + skill choices + slots for a (possibly changed) class name. */
	function applyClassSidegrades(className: string) {
		const record = classRecord(className);
		classTable = record ? parseClassTable(typeof record.table === 'string' ? record.table : undefined) : null;
		skillChoice = parseSkillChoices(typeof record?.prof_skills === 'string' ? record.prof_skills : undefined);
		// keep chosen skills that are still allowed, capped at the new count
		draft.skillProficiencies = draft.skillProficiencies
			.filter((s) => skillChoice.options.includes(s))
			.slice(0, skillChoice.count || draft.skillProficiencies.length);
	}

	function onClassChange(className: string) {
		draft.className = className;
		const record = classRecord(className);
		draft.classInfo = record ? classInfoFromSrd(record) : null;
		applyClassSidegrades(className);
		// a new class starts with fresh slots, and old rolls and subclass no longer apply
		draft.slots = slotsAtLevel(classTable, draft.level);
		draft.arcanaUsed = [];
		draft.hpRolls = {};
		draft.subclass = '';
	}

	function onRaceChange(raceName: string) {
		draft.raceName = raceName;
		const record = races.find((r) => r.name === raceName) as RaceEntry | undefined;
		draft.speed = record?.speed?.walk ?? null;
	}

	function onLevelChange(level: number) {
		const before = slotTotals;
		draft.level = Math.max(1, Math.min(20, Math.round(level)));
		draft.slots = growSlots(draft.slots, before, slotTotals);
	}

	function toggleSkill(name: string, on: boolean) {
		if (on) {
			if (draft.skillProficiencies.length >= skillChoice.count) return;
			draft.skillProficiencies = [...draft.skillProficiencies, name];
		} else {
			draft.skillProficiencies = draft.skillProficiencies.filter((s) => s !== name);
		}
	}

	function setScore(key: AbilityKey, value: string) {
		const n = parseInt(value, 10);
		draft.scores[key] = Number.isFinite(n) ? Math.max(1, Math.min(30, n)) : 10;
	}

	function useStandardArray() {
		ABILITY_KEYS.forEach((k, i) => (draft.scores[k] = STANDARD_ARRAY[i]));
	}

	function rollScores() {
		for (const k of ABILITY_KEYS) {
			draft.scores[k] = rollAbilityScore().total;
		}
	}

	function clearScores() {
		for (const k of ABILITY_KEYS) draft.scores[k] = 10;
	}

	function addEquipmentRow() {
		draft.equipment = [...draft.equipment, { name: '', qty: 1 }];
	}

	function removeEquipmentRow(i: number) {
		draft.equipment = draft.equipment.filter((_, idx) => idx !== i);
	}

	async function onSave() {
		if (!draft.name.trim()) {
			savedFlag = 'Give the character a name first.';
			return;
		}
		try {
			const plain = JSON.parse(JSON.stringify(draft)) as CharacterDraft;
			const character = saveCharacter(normalizeDraft(plain), editingId ?? undefined);
			const code = getInviteCode();
			if (code) {
				const r = await pushCharacter(character);
				savedFlag = r.ok ? 'Saved and synced.' : `Saved locally (sync failed: ${r.error}).`;
			} else {
				savedFlag = 'Saved on this device.';
			}
			goto(`/characters/${character.id}`);
		} catch (e) {
			savedFlag = e instanceof Error ? e.message : String(e);
		}
	}
</script>

<svelte:head>
	<title>{editingId ? 'Edit' : 'New'} character - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>{editingId ? 'Edit character' : 'New character'}</h1>
		<p class="sub">Rules data: SRD 5.1 (CC-BY-4.0). Auto-calcs update as you type.</p>
	</div>
</div>

{#if loadError}
	<p class="error">Could not load SRD class/species data: {loadError}</p>
{/if}

<div class="builder-grid">
	<div class="stack">
		<div class="card">
			<div class="sect">Basics</div>
			<label>
				Name
				<input class="input" type="text" bind:value={draft.name} placeholder="e.g. Brunkli" />
			</label>

			<label>
				Class (SRD 5.1)
				<select onchange={(e) => onClassChange((e.target as HTMLSelectElement).value)}>
					<option value="">Choose a class</option>
					{#each classes as c (c.slug)}
						<option value={c.name} selected={draft.className === c.name}>{c.name}</option>
					{/each}
				</select>
			</label>

			<label>
				Species (SRD 5.1)
				<select onchange={(e) => onRaceChange((e.target as HTMLSelectElement).value)}>
					<option value="">Choose a species</option>
					{#each races as r (r.slug)}
						<option value={r.name} selected={draft.raceName === r.name}>{r.name}</option>
					{/each}
				</select>
			</label>
			{#if raceAsiText}
				<p class="field-hint">Species ability scores: {raceAsiText} (factor these in below)</p>
			{/if}

			<label>
				Level: <strong class="gold num">{draft.level}</strong>
				<input type="range" min="1" max="20" step="1" value={draft.level}
					oninput={(e) => onLevelChange(parseInt((e.target as HTMLInputElement).value, 10))}
					style="width:100%; accent-color: var(--gold)" />
			</label>

			<span class="flabel">Hit point mode</span>
			<div class="seg" role="group" aria-label="Hit point mode">
				<button class:on={draft.hpMode === 'average'} aria-pressed={draft.hpMode === 'average'} onclick={() => (draft.hpMode = 'average')}>Average (convenience)</button>
				<button class:on={draft.hpMode === 'max'} aria-pressed={draft.hpMode === 'max'} onclick={() => (draft.hpMode = 'max')}>Max rolls</button>
			</div>

			{#if rolledLevels.length}
				<p class="field-hint">
					Hit dice rolled when levelling up are used for level {rolledLevels.join(', ')}.
				</p>
				<button class="btn btn-sm" onclick={() => (draft.hpRolls = {})}>Clear rolled HP</button>
			{/if}

			<div class="grid cols-2">
				<div>
					<label>
						Armour class (optional)
						<input
							class="input"
							type="number"
							value={draft.armorClass ?? ''}
							oninput={(e) => {
								const v = (e.target as HTMLInputElement).value;
								draft.armorClass = v === '' ? null : parseInt(v, 10);
							}}
						/>
					</label>
				</div>
				<div>
					<label>
						Speed (ft)
						<input
							class="input"
							type="number"
							value={draft.speed ?? ''}
							oninput={(e) => {
								const v = (e.target as HTMLInputElement).value;
								draft.speed = v === '' ? null : parseInt(v, 10);
							}}
						/>
					</label>
				</div>
			</div>

			<label>
				Notes
				<textarea rows="3" bind:value={draft.notes}></textarea>
			</label>
		</div>

		<div class="card">
			<div class="sect">Ability scores</div>
			<div class="row" style="margin-bottom:0.7rem">
				<button class="btn btn-sm" onclick={useStandardArray}>Standard array</button>
				<button class="btn btn-sm" onclick={rollScores}>Roll 4d6 drop lowest</button>
				<button class="btn btn-sm btn-ghost" onclick={clearScores}>Reset to 10</button>
			</div>
			<div class="grid cols-3">
				{#each ABILITY_KEYS as key (key)}
					<div class="ab-tile">
						<div class="ab-name">{ABILITY_LABELS[key]}</div>
						<input
							class="input ab-input num"
							type="number"
							min="1"
							max="30"
							value={draft.scores[key]}
							aria-label={`${ABILITY_LABELS[key]} score`}
							oninput={(e) => setScore(key, (e.target as HTMLInputElement).value)}
						/>
						<span class="ab-mod num">{abilityModifier(draft.scores[key]) >= 0 ? '+' : ''}{abilityModifier(draft.scores[key])}</span>
					</div>
				{/each}
			</div>
		</div>
	</div>

	<div class="stack">
		<div class="card">
			<div class="sect">Proficiencies &amp; skills</div>
			<p>
				<strong>Saving throws:</strong>
				{#if computed.savingThrowProficiencies.length}
					{computed.savingThrowProficiencies.map((k) => ABILITY_LABELS[k]).join(', ')}
					<span class="badge badge-gold" style="margin-left:0.3rem">from class</span>
				{:else}
					<span class="muted">choose a class</span>
				{/if}
			</p>
			{#if skillChoice.count > 0}
				<span class="flabel">
					Skills: pick {skillChoice.count} of {skillChoice.options.length}
					{#if draft.skillProficiencies.length === skillChoice.count}
						<span class="ok small">✓ done</span>
					{/if}
				</span>
				<div class="skill-grid">
					{#each skillChoice.options as s (s)}
						<label class="check">
							<input
								type="checkbox"
								checked={draft.skillProficiencies.includes(s)}
								onchange={(e) => toggleSkill(s, (e.target as HTMLInputElement).checked)}
								disabled={!draft.skillProficiencies.includes(s) && draft.skillProficiencies.length >= skillChoice.count}
							/>
							{s}
						</label>
					{/each}
				</div>
			{:else if draft.className}
				<p class="muted small">This class picks no skills in the SRD data.</p>
			{/if}
		</div>

		<div class="card">
			<div class="sect">Spellcasting</div>
			{#if !draft.classInfo}
				<p class="muted small">Choose a class to see its spellcasting.</p>
		{:else if !isCaster}
				<p class="muted small">
					{draft.className} is not a spellcaster in the SRD data
					{spellcastingLabel ? `(spellcasting ability: ${spellcastingLabel})` : ''}.
				</p>
			{:else}
				<p class="small muted" style="margin-top:-0.3rem">
					{#if classTable?.isWarlock}
						Pact Magic: <strong class="gold num">{slotTotals[1] ?? 0}</strong> slots, all level
						<strong class="gold num">{pactLevel}</strong> at level {draft.level}.
					{:else}
						Slots per spell level at level {draft.level}:
					{/if}
				</p>
				{#if !classTable?.isWarlock}
					<div class="slot-preview">
						{#each Object.entries(slotTotals) as [lvl, n] (lvl)}
							<span class="chip num">lvl {lvl}: {n}</span>
						{/each}
					</div>
				{/if}
				<p class="field-hint">
					{spellcastingLabel ? `Spellcasting ability: ${spellcastingLabel}. ` : ''}
					Current slots are spent and restored on the character sheet.
				</p>
			{/if}
		</div>

		<div class="card">
			<div class="sect">Equipment</div>
			{#each draft.equipment as item, i (i)}
				<div class="row" style="margin-bottom:0.4rem">
					<input
						class="input"
						type="text"
						placeholder="e.g. Chain shirt"
						bind:value={item.name}
						style="flex:1; min-width: 8rem"
					/>
					<input
						class="input num"
						type="number"
						min="0"
						bind:value={item.qty}
						style="width: 5rem"
						aria-label="Quantity"
					/>
					<button
						class="btn btn-sm btn-icon btn-danger"
						aria-label={`Remove ${item.name || 'row'}`}
						onclick={() => removeEquipmentRow(i)}>
						<Icon name="trash" size={16} />
					</button>
				</div>
			{/each}
			<button class="btn btn-sm btn-ghost" onclick={addEquipmentRow}>
				<Icon name="plus" size={15} /> Add item
			</button>
			{#if draft.classInfo}
				<p class="field-hint">
					The SRD's full starting-equipment list for {draft.className} shows on the sheet.
				</p>
			{/if}
		</div>

		<div class="card">
			<div class="sect">Auto-calculated</div>
			<div class="grid cols-2">
				<p><strong>Proficiency:</strong> <span class="gold num">+{computed.proficiency}</span></p>
				<p>
					<strong>Max HP:</strong>
					<span class="gold num">{computed.maxHp || 'Choose a class'}</span>
					{draft.classInfo ? `(level ${draft.level}, d${draft.classInfo.hitDiceSides}, ${draft.hpMode})` : ''}
				</p>
				<p><strong>Spellcasting:</strong> {spellcastingLabel ?? 'None'}</p>
				<p><strong>Skills:</strong> <span class="num">{draft.skillProficiencies.length}</span> chosen</p>
			</div>
		</div>
	</div>
</div>

{#if savedFlag}
	<p class="small muted">{savedFlag}</p>
{/if}

<div class="row" style="margin-top:0.4rem">
	<button class="btn btn-primary" onclick={onSave}>{editingId ? 'Save changes' : 'Create character'}</button>
	<button class="btn btn-ghost" onclick={() => goto('/characters')}>Cancel</button>
</div>

<p class="small faint">
	Average uses the fixed value in the SRD class entry. Max rolls is a house option. To roll each
	level, create the character at level 1 and use Level up on the sheet.
</p>

<style>
	@media (min-width: 900px) {
		.builder-grid {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 0 1rem;
			align-items: start;
		}
	}
	.ab-input {
		width: 4.5rem;
		min-height: 44px;
		text-align: center;
		font-size: 1.15rem;
		font-weight: 700;
		padding: 0.2rem;
		margin: 0.15rem 0 0.3rem;
	}
	.skill-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0.1rem;
	}
	@media (min-width: 480px) {
		.skill-grid {
			grid-template-columns: 1fr 1fr;
		}
	}
	.slot-preview {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.5rem 0;
	}
</style>