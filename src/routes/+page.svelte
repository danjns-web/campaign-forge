<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { listCharacters } from '#lib/stores/characters.svelte.ts';
	import { listCustom } from '#lib/stores/custom.svelte.ts';
	import { listCampaigns } from '#lib/stores/campaigns.svelte.ts';
	import { roll } from '#lib/core/dice.ts';
	import Icon from '#lib/components/Icon.svelte';

	let charCount = $state(0);
	let brewCount = $state(0);
	let campaignCount = $state(0);

	let quickResult = $state<{ total: number; rolls: number[] } | null>(null);

	onMount(() => {
		charCount = listCharacters().length;
		brewCount = listCustom().length;
		campaignCount = listCampaigns().length;
	});

	function quickRoll() {
		const r = roll('d20');
		quickResult = { total: r.total, rolls: r.rolls };
	}

	const features = $derived([
		{
			href: '/compendium',
			icon: 'book',
			title: 'Compendium',
			text: 'Browse and search the SRD: monsters, spells, classes, species, equipment and more.'
		},
		{
			href: '/characters',
			icon: 'shield',
			title: 'Characters',
			text:
				charCount > 0
					? `${charCount} saved on this device.`
					: 'Build sheets with auto-calculated modifiers, HP and saves.'
		},
		{
			href: '/dice',
			icon: 'dice',
			title: 'Dice',
			text: 'Dice pools, advantage, modifiers. History kept on this device.'
		},
		{
			href: '/vtt',
			icon: 'map',
			title: 'Battle table',
			text: 'Place character, SRD and homebrew tokens, move them and paint fog.'
		},
		{
			href: '/campaigns',
			icon: 'banner',
			title: 'Campaigns',
			text:
				campaignCount > 0
					? `${campaignCount} campaign${campaignCount === 1 ? '' : 's'}: party, journal and combat tracker.`
					: 'Group the party, keep a journal and run initiative.'
		},
		{
			href: '/homebrew',
			icon: 'flask',
			title: 'Homebrew',
			text:
				brewCount > 0
					? `${brewCount} custom entr${brewCount === 1 ? 'y' : 'ies'}: your monsters, NPCs and items.`
					: 'Create your own monsters, NPCs and items, searchable next to the SRD.'
		},
		{
			href: '/backup',
			icon: 'download',
			title: 'Backup & restore',
			text: 'Export every local record to one JSON file, or merge and replace from a backup.'
		}
	]);
</script>

<svelte:head>
	<title>Campaign Forge</title>
</svelte:head>

<section class="hero">
	<h1>Campaign Forge</h1>
	<p class="tagline">
		A table toolkit for your D&D group. Free and local-first: SRD content plus your
		group's own homebrew, saved in this browser.
	</p>
	<div class="cta">
		<button class="btn btn-primary" onclick={() => goto('/compendium')}>
			<Icon name="book" size={18} /> Open the compendium
		</button>
		<button class="btn btn-ghost" onclick={() => goto('/characters/new')}>
			<Icon name="plus" size={18} /> New character
		</button>
	</div>
</section>

<div class="grid cols-3">
	{#each features as f (f.href)}
		<a class="card feature" href={f.href}>
			<div class="f-icon"><Icon name={f.icon} size={22} /></div>
			<h3>{f.title}</h3>
			<p class="muted small" style="margin:0">{f.text}</p>
		</a>
	{/each}

	<div class="card feature">
		<div class="f-icon"><Icon name="d20" size={22} /></div>
		<h3>Quick d20</h3>
		{#if quickResult}
			<p class="num" style:font-size="1.6rem" style:font-weight="700" style:margin="0.1rem 0 0.4rem"
				class:error={quickResult.total === 1} class:ok={quickResult.total === 20}>
				{quickResult.total}
				<span class="muted small num">[{quickResult.rolls.join(', ')}]</span>
			</p>
		{:else}
			<p class="muted small" style="margin:0 0 0.4rem">One click, one die, no signup.</p>
		{/if}
		<button class="btn btn-sm" onclick={quickRoll}>Roll d20</button>
		<a class="small" href="/dice" style="margin-left:0.6rem">Full roller →</a>
	</div>
</div>

<p class="small muted" style="margin-top:1.2rem">
	Content: System Reference Document 5.1 (CC-BY-4.0, Wizards of the Coast) plus your group's own
	homebrew. Attribution lives in the footer.
</p>