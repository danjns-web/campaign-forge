<script lang="ts">
	import type { CharacterDraft, SheetSpell } from '#lib/core/character.ts';
	import { pactSlotLevel, slotsAtLevel, type ClassTable } from '#lib/core/class-tables.ts';
	import {
		castOptions,
		castSpell,
		castingRules,
		maxSpellLevel,
		preparedLimit,
		slotsLeft,
		spellNumbers,
		type CastOption
	} from '#lib/core/spells.ts';
	import { roll } from '#lib/core/dice.ts';
	import { signed } from '#lib/core/attacks.ts';
	import { loadCategory, type SrdSpellRecord } from '#lib/core/srd.ts';
	import Icon from '#lib/components/Icon.svelte';
	import SpellPicker from './SpellPicker.svelte';
	import SrdText from './SrdText.svelte';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		table,
		classDesc,
		actions
	}: {
		draft: CharacterDraft;
		table: ClassTable;
		classDesc: string;
		actions: SheetActions;
	} = $props();

	let records = $state.raw<SrdSpellRecord[]>([]);
	let loadError = $state('');
	let adding = $state(false);
	/** chosen slot level per spell slug, when not the lowest available */
	let chosen = $state<Record<string, string>>({});

	loadCategory('spells')
		.then((d) => (records = d.results as unknown as SrdSpellRecord[]))
		.catch(() => (loadError = 'The SRD spell list did not load. Reload the page to try again.'));

	const bySlug = $derived(new Map(records.map((r) => [r.slug, r])));
	const totals = $derived(slotsAtLevel(table, draft.level));
	const rules = $derived(castingRules(classDesc));
	const numbers = $derived(spellNumbers(draft));
	const topLevel = $derived(maxSpellLevel(table, draft.level));
	const cantrips = $derived(draft.spells.filter((s) => s.level === 0).length);
	const levelled = $derived(draft.spells.filter((s) => s.level > 0));
	const cantripsKnown = $derived(table.cantripsKnown[draft.level] ?? 0);
	const spellsKnown = $derived(table.spellsKnown[draft.level] ?? 0);
	const prepared = $derived(levelled.filter((s) => s.prepared).length);
	const groups = $derived(
		[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
			.map((level) => ({
				level,
				spells: draft.spells
					.filter((s) => s.level === level)
					.sort((a, b) => a.name.localeCompare(b.name))
			}))
			.filter((g) => g.spells.length)
	);

	const optionId = (o: CastOption) => `${o.kind}-${o.key}`;
	const optionLabel = (o: CastOption) =>
		o.kind === 'arcanum'
			? `Mystic Arcanum (${o.left ? 'ready' : 'used'})`
			: `Level ${o.level} slot (${o.left} left)`;

	function pickOption(spell: SheetSpell, options: CastOption[]): CastOption | undefined {
		const ready = options.filter((o) => o.left > 0);
		return ready.find((o) => optionId(o) === chosen[spell.slug]) ?? ready[0];
	}

	function cast(spell: SheetSpell, option: CastOption | null, ritual = false) {
		const concentration = bySlug.get(spell.slug)?.requires_concentration === true;
		const how = ritual
			? 'as a ritual. No slot spent'
			: !option
				? '. No slot spent'
				: option.kind === 'arcanum'
					? 'with Mystic Arcanum'
					: `with a level ${option.level} slot`;
		const dropped =
			concentration && draft.concentration && draft.concentration !== spell.name
				? ` Concentration on ${draft.concentration} ends.`
				: '';
		actions.save(
			castSpell(draft, table, { name: spell.name, concentration }, option),
			`Cast ${spell.name}${how.startsWith('.') ? '' : ' '}${how}.${dropped}`
		);
	}

	function setSlot(key: number, value: number) {
		actions.save({
			...draft,
			slots: { ...draft.slots, [key]: Math.max(0, Math.min(totals[key], value)) }
		});
	}

	function setPrepared(spell: SheetSpell, box: HTMLInputElement) {
		const spells = draft.spells.map((s) =>
			s.slug === spell.slug ? { ...s, prepared: box.checked } : s
		);
		if (!actions.save({ ...draft, spells })) box.checked = spell.prepared;
	}

	function remove(spell: SheetSpell) {
		actions.save(
			{ ...draft, spells: draft.spells.filter((s) => s.slug !== spell.slug) },
			`Removed ${spell.name}.`
		);
	}

	function spellAttack() {
		if (!numbers) return;
		const bonus = numbers.attackBonus;
		const r = roll(bonus ? `d20${signed(bonus)}` : 'd20', actions.mode());
		const note =
			r.kept[0] === 20
				? 'Critical hit. Roll the damage dice twice.'
				: r.kept[0] === 1
					? 'Natural 1: a miss.'
					: undefined;
		actions.showRoll('Spell attack', r, note);
	}
</script>

<section class="card" aria-labelledby="spells-title">
	<h2 class="sect" id="spells-title">Spells</h2>

	{#if numbers}
		<div class="facts">
			<div class="fact"><span class="small muted">Spell save DC</span><strong class="num" data-testid="spell-dc">{numbers.saveDc}</strong></div>
			<button class="fact" aria-label="Roll spell attack" onclick={spellAttack}>
				<span class="small muted">Spell attack</span><strong class="num gold">{signed(numbers.attackBonus)}</strong>
			</button>
		</div>
	{/if}

	{#if draft.concentration}
		<div class="conc">
			<span><span class="small muted">Concentrating on</span> <strong>{draft.concentration}</strong></span>
			<button class="btn btn-sm" onclick={() => actions.save({ ...draft, concentration: null }, 'Concentration ended.')}>End concentration</button>
		</div>
	{/if}

	{#each Object.entries(totals) as [k, total] (k)}
		{@const key = Number(k)}
		{@const left = slotsLeft(draft, totals, key)}
		{@const label = table.isWarlock ? 'pact' : `level ${k}`}
		<div class="slot-row">
			<span class="slot-label">
				{table.isWarlock ? `Pact Magic (level ${pactSlotLevel(table, draft.level)})` : `Level ${k} slots`}
			</span>
			<span class="stepper">
				<button class="step" aria-label={`Fewer ${label} slots`} disabled={left <= 0} onclick={() => setSlot(key, left - 1)}>−</button>
				<span class="step-count num" data-testid={`slots-${k}`}>{left} / {total}</span>
				<button class="step" aria-label={`More ${label} slots`} disabled={left >= total} onclick={() => setSlot(key, left + 1)}>+</button>
			</span>
		</div>
	{/each}

	<p class="small muted counts">
		{#if cantripsKnown}<span>Cantrips: {cantrips} of {cantripsKnown}</span>{/if}
		{#if spellsKnown}<span>Spells known: {levelled.length} of {spellsKnown}</span>{/if}
		{#if rules.prepares && topLevel > 0}<span>Prepared: {prepared} of {preparedLimit(draft, rules)}</span>{/if}
	</p>

	{#each groups as g (g.level)}
		<h3 class="level">{g.level === 0 ? 'Cantrips' : `Level ${g.level}`}</h3>
		<ul class="list">
			{#each g.spells as s (s.slug)}
				{@const rec = bySlug.get(s.slug)}
				{@const options = castOptions(draft, table, s.level)}
				{@const option = pickOption(s, options)}
				{@const ready = s.level === 0 || !rules.prepares || s.prepared}
				<li>
					<details>
						<summary>
							<span class="s-name">{s.name}</span>
							{#if rec?.requires_concentration}<span class="badge">Concentration</span>{/if}
							{#if rec?.can_be_cast_as_ritual}<span class="badge">Ritual</span>{/if}
						</summary>
						{#if rec}
							<dl class="small">
								<div><dt>Casting time</dt><dd>{rec.casting_time}</dd></div>
								<div><dt>Range</dt><dd>{rec.range}</dd></div>
								<div><dt>Components</dt><dd>{rec.components}{rec.material ? ` (${rec.material})` : ''}</dd></div>
								<div><dt>Duration</dt><dd>{rec.requires_concentration ? 'Concentration, ' : ''}{rec.duration}</dd></div>
								<div><dt>School</dt><dd>{rec.school}</dd></div>
							</dl>
							<SrdText text={rec.desc} />
							{#if rec.higher_level}
								<p class="small"><strong>At higher levels.</strong></p>
								<SrdText text={rec.higher_level} />
							{/if}
						{:else}
							<p class="small muted">{loadError || 'Loading the SRD text.'}</p>
						{/if}
						<button class="btn btn-sm btn-danger" onclick={() => remove(s)}>Remove {s.name}</button>
					</details>
					<div class="cast">
						{#if s.level > 0 && rules.prepares}
							<label class="check">
								<input type="checkbox" checked={s.prepared} aria-label={`${s.name} prepared`} onchange={(e) => setPrepared(s, e.currentTarget)} />
								Prepared
							</label>
						{/if}
						{#if s.level === 0}
							<button class="btn btn-sm" aria-label={`Cast ${s.name}`} onclick={() => cast(s, null)}>Cast</button>
						{:else}
							{#if options.length > 1}
								<select
									aria-label={`Slot for ${s.name}`}
									value={option ? optionId(option) : ''}
									disabled={!option || !ready}
									onchange={(e) => (chosen[s.slug] = e.currentTarget.value)}
								>
									{#if !option}<option value="">No slots left</option>{/if}
									{#each options as o (optionId(o))}
										<option value={optionId(o)} disabled={o.left < 1}>{optionLabel(o)}</option>
									{/each}
								</select>
							{:else if options.length === 1}
								<span class="small muted num">{optionLabel(options[0])}</span>
							{:else}
								<span class="small muted">No slot high enough</span>
							{/if}
							<button class="btn btn-sm" aria-label={`Cast ${s.name}`} disabled={!option || !ready} onclick={() => option && cast(s, option)}>Cast</button>
							{#if rules.rituals && rec?.can_be_cast_as_ritual}
								<button class="btn btn-sm btn-ghost" aria-label={`Cast ${s.name} as a ritual`} disabled={!ready && !rules.ritualUnprepared} onclick={() => cast(s, null, true)}>Ritual</button>
							{/if}
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/each}

	{#if loadError}<p class="small error" role="alert">{loadError}</p>{/if}
	<button class="btn btn-sm btn-ghost" aria-expanded={adding} onclick={() => (adding = !adding)}>
		<Icon name={adding ? 'x' : 'plus'} size={15} /> {adding ? 'Close spell list' : 'Add spells'}
	</button>
	{#if adding}
		<SpellPicker {draft} {records} {topLevel} {actions} />
	{/if}
</section>

<style>
	.facts {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.6rem;
		margin-bottom: 0.7rem;
	}
	.fact {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-height: 44px;
		padding: 0.5rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--panel-2);
		color: var(--text);
		text-align: left;
	}
	button.fact:hover {
		border-color: var(--gold-soft);
	}
	.fact strong {
		font-family: var(--font-display);
		font-size: 1.3rem;
	}
	.conc {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-bottom: 0.7rem;
		padding: 0.5rem 0.7rem;
		border: 1px solid var(--gold-soft);
		border-radius: var(--radius-sm);
		background: var(--gold-faint);
	}
	.slot-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 0.35rem 0;
		border-bottom: 1px solid var(--line);
	}
	.slot-label {
		font-weight: 600;
	}
	.step-count {
		min-width: 3.2rem;
	}
	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
	}
	.level {
		margin: 1rem 0 0.2rem;
		color: var(--gold);
		font-size: 1rem;
	}
	.list {
		list-style: none;
		margin: 0 0 0.7rem;
		padding: 0;
	}
	.list li {
		padding: 0.3rem 0;
		border-bottom: 1px solid var(--line);
	}
	summary {
		min-height: 44px;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
		cursor: pointer;
	}
	.s-name {
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: var(--gold-soft);
		text-underline-offset: 4px;
	}
	details[open] {
		padding-bottom: 0.6rem;
	}
	dl {
		margin: 0.2rem 0 0.6rem;
	}
	dl div {
		display: flex;
		gap: 0.4rem;
	}
	dt {
		color: var(--muted);
		flex: 0 0 6.5rem;
	}
	dd {
		margin: 0;
		min-width: 0;
	}
	.cast {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding-bottom: 0.3rem;
	}
	.cast select {
		width: auto;
		max-width: 100%;
	}
	.cast .check {
		margin: 0;
	}
</style>
