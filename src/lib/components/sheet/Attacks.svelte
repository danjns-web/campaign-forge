<script lang="ts">
	import { ABILITY_LABELS, computeCharacter, type Attack, type CharacterDraft } from '#lib/core/character.ts';
	import {
		attackAbility,
		attackBonus,
		damageNotation,
		rollAttack,
		rollDamage,
		signed
	} from '#lib/core/attacks.ts';
	import Icon from '#lib/components/Icon.svelte';
	import AttackForm from './AttackForm.svelte';
	import type { SheetActions } from './types.ts';

	let {
		draft,
		profWeapons,
		critFrom,
		actions
	}: {
		draft: CharacterDraft;
		profWeapons: unknown;
		critFrom: number;
		actions: SheetActions;
	} = $props();

	/** 'new', an attack id, or null when no form is open */
	let editing = $state<string | null>(null);
	/** attack whose next damage roll is a critical hit */
	let critId = $state<string | null>(null);

	const comp = $derived(computeCharacter(draft));

	function attack(a: Attack) {
		const r = rollAttack(a, comp.modifiers, comp.proficiency, actions.mode(), critFrom);
		critId = r.critical ? a.id : null;
		const note = r.critical
			? 'Critical hit. Damage dice are doubled on the next damage roll.'
			: r.fumble
				? 'Natural 1: a miss.'
				: undefined;
		actions.showRoll(`${a.name} attack`, r.result, note);
	}

	function damage(a: Attack) {
		const critical = critId === a.id;
		const r = rollDamage(a, comp.modifiers, critical);
		if (!r) return;
		critId = null;
		actions.showRoll(`${a.name} ${critical ? 'critical ' : ''}damage`, r, a.damageType || undefined);
	}

	function put(a: Attack): boolean {
		const exists = draft.attacks.some((x) => x.id === a.id);
		const attacks = exists
			? draft.attacks.map((x) => (x.id === a.id ? a : x))
			: [...draft.attacks, a];
		const saved = actions.save({ ...draft, attacks });
		if (saved) editing = null;
		return saved;
	}

	function setGrip(a: Attack, box: HTMLInputElement) {
		if (!put({ ...a, twoHanded: box.checked })) box.checked = a.twoHanded;
	}

	function remove(a: Attack) {
		if (!confirm(`Remove ${a.name}?`)) return;
		if (actions.save({ ...draft, attacks: draft.attacks.filter((x) => x.id !== a.id) })) editing = null;
	}
</script>

<section class="card" aria-labelledby="attacks-title">
	<h2 class="sect" id="attacks-title">Attacks</h2>
	{#if draft.attacks.length === 0 && editing !== 'new'}
		<p class="small muted">No attacks yet. Add a weapon to roll attacks and damage from here.</p>
	{/if}
	<ul class="list">
		{#each draft.attacks as a (a.id)}
			{@const dmg = damageNotation(a, comp.modifiers, critId === a.id)}
			<li>
				<div class="head">
					<div class="name">
						<strong>{a.name}</strong>
						<span class="small muted">
							{ABILITY_LABELS[attackAbility(a, comp.modifiers)]}{a.proficient ? '' : ', not proficient'}{a.magicBonus ? `, ${signed(a.magicBonus)} magic` : ''}
						</span>
					</div>
					<button class="btn btn-sm btn-icon btn-ghost" aria-label={`Edit ${a.name}`} aria-expanded={editing === a.id} onclick={() => (editing = editing === a.id ? null : a.id)}>
						<Icon name="pencil" size={16} />
					</button>
				</div>
				<div class="rolls">
					<button class="btn btn-sm" aria-label={`Roll ${a.name} attack`} onclick={() => attack(a)}>
						<Icon name="d20" size={16} /> Attack <span class="num gold">{signed(attackBonus(a, comp.modifiers, comp.proficiency))}</span>
					</button>
					{#if dmg}
						<button class="btn btn-sm" class:crit={critId === a.id} aria-label={`Roll ${a.name} ${critId === a.id ? 'critical ' : ''}damage`} onclick={() => damage(a)}>
							<Icon name="dice" size={16} /> {critId === a.id ? 'Critical' : 'Damage'} <span class="num gold">{dmg}</span>
						</button>
					{:else}
						<span class="small muted">No damage</span>
					{/if}
				</div>
				{#if a.versatileDice}
					<label class="check">
						<input type="checkbox" checked={a.twoHanded} onchange={(e) => setGrip(a, e.currentTarget)} />
						Two hands ({a.versatileDice})
					</label>
				{/if}
				{#if editing === a.id}
					<AttackForm attack={a} {profWeapons} onsave={put} oncancel={() => (editing = null)} onremove={() => remove(a)} />
				{/if}
			</li>
		{/each}
	</ul>
	{#if editing === 'new'}
		<AttackForm {profWeapons} onsave={put} oncancel={() => (editing = null)} />
	{:else}
		<button class="btn btn-sm btn-ghost" onclick={() => (editing = 'new')}>
			<Icon name="plus" size={15} /> Add attack
		</button>
	{/if}
	<p class="field-hint">
		Attack rolls use the Normal, Advantage or Disadvantage setting above.{critFrom < 20 ? ` Your subclass scores a critical hit on ${critFrom} to 20.` : ''}
	</p>
</section>

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.list li {
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--line);
	}
	.list li:last-child {
		margin-bottom: 0.7rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}
	.name {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.rolls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.4rem;
	}
	.crit {
		border-color: var(--gold);
		background: var(--gold-faint);
	}
</style>
