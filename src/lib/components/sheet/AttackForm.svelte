<script lang="ts">
	import { untrack } from 'svelte';
	import { ABILITY_KEYS, ABILITY_LABELS, type Attack } from '#lib/core/character.ts';
	import { attackFromWeapon, emptyAttack, isDamageDice } from '#lib/core/attacks.ts';
	import { loadCategory, type SrdWeaponRecord } from '#lib/core/srd.ts';

	let {
		attack,
		profWeapons,
		onsave,
		oncancel,
		onremove
	}: {
		attack?: Attack;
		profWeapons: unknown;
		onsave: (a: Attack) => void;
		oncancel: () => void;
		onremove?: () => void;
	} = $props();

	const uid = $props.id();
	// the form edits its own copy; nothing changes until it is saved
	const form = $state(untrack(() => (attack ? { ...attack } : { ...emptyAttack(), id: '' })));
	let weapons = $state<SrdWeaponRecord[]>([]);
	let error = $state('');

	if (untrack(() => !attack)) {
		loadCategory('weapons')
			.then((d) => (weapons = d.results as unknown as SrdWeaponRecord[]))
			.catch(() => (error = 'The SRD weapon list did not load. You can still type an attack in.'));
	}

	function pick(slug: string) {
		const weapon = weapons.find((w) => w.slug === slug);
		Object.assign(form, weapon ? attackFromWeapon(weapon, profWeapons) : emptyAttack());
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!form.name.trim()) {
			error = 'Give the attack a name.';
		} else if (!isDamageDice(form.damageDice) || !isDamageDice(form.versatileDice)) {
			error = 'Write damage as dice, such as 1d8 or 2d6, or leave it blank.';
		} else {
			onsave({
				...$state.snapshot(form),
				id: form.id || crypto.randomUUID(),
				name: form.name.trim(),
				damageDice: form.damageDice.trim(),
				versatileDice: form.versatileDice.trim(),
				twoHanded: form.twoHanded && !!form.versatileDice.trim(),
				magicBonus: Math.max(-10, Math.min(10, Math.round(form.magicBonus || 0)))
			});
		}
	}
</script>

<form class="form" onsubmit={submit} novalidate>
	{#if !attack}
		<label for="{uid}-srd">SRD weapon</label>
		<select id="{uid}-srd" onchange={(e) => pick(e.currentTarget.value)}>
			<option value="">Type in my own</option>
			{#each weapons as w (w.slug)}<option value={w.slug}>{w.name}</option>{/each}
		</select>
	{/if}
	<div class="fields">
		<div>
			<label for="{uid}-name">Attack name</label>
			<input id="{uid}-name" class="input" type="text" bind:value={form.name} />
		</div>
		<div>
			<label for="{uid}-dice">Damage dice</label>
			<input id="{uid}-dice" class="input" type="text" placeholder="1d8" bind:value={form.damageDice} />
		</div>
		<div>
			<label for="{uid}-type">Damage type</label>
			<input id="{uid}-type" class="input" type="text" placeholder="slashing" bind:value={form.damageType} />
		</div>
		<div>
			<label for="{uid}-vers">Two-handed dice (versatile)</label>
			<input id="{uid}-vers" class="input" type="text" placeholder="None" bind:value={form.versatileDice} />
		</div>
		<div>
			<label for="{uid}-magic">Magic bonus</label>
			<input id="{uid}-magic" class="input" type="number" min="-10" max="10" bind:value={form.magicBonus} />
		</div>
		<div>
			<label for="{uid}-ability">Ability</label>
			<select id="{uid}-ability" bind:value={form.ability}>
				<option value={null}>Automatic</option>
				{#each ABILITY_KEYS as k (k)}<option value={k}>{ABILITY_LABELS[k]}</option>{/each}
			</select>
		</div>
	</div>
	<div class="row">
		<label class="check"><input type="checkbox" bind:checked={form.proficient} /> Proficient</label>
		<label class="check"><input type="checkbox" bind:checked={form.finesse} /> Finesse</label>
		<label class="check"><input type="checkbox" bind:checked={form.ranged} /> Ranged weapon</label>
	</div>
	{#if error}<p class="small error" role="alert">{error}</p>{/if}
	<div class="row">
		<button class="btn btn-sm btn-primary" type="submit">{attack ? 'Save attack' : 'Add to sheet'}</button>
		<button class="btn btn-sm btn-ghost" type="button" onclick={oncancel}>Cancel</button>
		{#if onremove}<button class="btn btn-sm btn-danger" type="button" onclick={onremove}>Remove</button>{/if}
	</div>
</form>

<style>
	.form {
		margin-top: 0.6rem;
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--panel-2);
	}
	.form > label:first-child {
		margin-top: 0;
	}
	.fields {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0 0.7rem;
		align-items: end;
	}
	@media (min-width: 720px) {
		.fields {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.form .row {
		margin-top: 0.6rem;
	}
	.check {
		margin: 0;
	}
</style>
