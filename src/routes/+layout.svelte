<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import '../app.css';
	import { page } from '$app/state';
	import { initCharacters } from '#lib/stores/characters.svelte.ts';
	import { initSettings } from '#lib/stores/settings.svelte.ts';
	import { initHistory } from '#lib/stores/history.svelte.ts';
	import { initCustom } from '#lib/stores/custom.svelte.ts';
	import { initCampaigns } from '#lib/stores/campaigns.svelte.ts';
	import { initVtt } from '#lib/stores/vtt.svelte.ts';
	import { clearStorageError, getStorageError } from '#lib/stores/storage.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// safe on the server: each init guards on browser
	initCharacters();
	initSettings();
	initHistory();
	initCustom();
	initCampaigns();
	initVtt();

	const nav = [
		{ href: '/compendium', label: 'Compendium', icon: 'book' },
		{ href: '/characters', label: 'Characters', icon: 'shield' },
		{ href: '/dice', label: 'Dice', icon: 'dice' },
		{ href: '/vtt', label: 'Table', icon: 'map' },
		{ href: '/rooms', label: 'Rooms', icon: 'star' },
		{ href: '/campaigns', label: 'Campaigns', icon: 'banner' },
		{ href: '/homebrew', label: 'Homebrew', icon: 'flask' }
	];

	function active(href: string): boolean {
		const p = page.url.pathname;
		return p === href || p.startsWith(href + '/');
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content="#131017" />
</svelte:head>

<header class="site-header">
	<div class="container">
		<a class="brand" href="/">
			<Icon name="d20" size={24} />
			Campaign Forge
		</a>
		<nav class="nav" aria-label="Main">
			<a href="/" class:active={page.url.pathname === '/'}>Home</a>
			{#each nav as item (item.href)}
				<a href={item.href} class:active={active(item.href)}>{item.label}</a>
			{/each}
		</nav>
	</div>
</header>

<nav class="tabbar" aria-label="Primary">
	<a href="/" class:active={page.url.pathname === '/'}>
		<Icon name="home" size={21} />
		<span>Home</span>
	</a>
	{#each nav as item (item.href)}
		<a href={item.href} class:active={active(item.href)}>
			<Icon name={item.icon} size={21} />
			<span>{item.label}</span>
		</a>
	{/each}
</nav>

{#if getStorageError()}
	<div class="container" style="margin-top:0.9rem">
		<div class="card" role="alert" style="border-color: var(--crimson-soft)">
			<div class="sect" style="color:#e58a82">Storage problem</div>
			<p class="small" style="margin:0 0 0.7rem">{getStorageError()}</p>
			<div class="row">
				<a class="btn btn-sm" href="/backup">Download a backup</a>
				<button class="btn btn-sm btn-ghost" onclick={() => clearStorageError()}>Dismiss</button>
			</div>
		</div>
	</div>
{/if}

<main class="container">
	{@render children()}
</main>

<footer class="site-footer">
	<div class="container">
		<p>
			This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by
			Wizards of the Coast LLC and available at
			<a href="https://dnd.wizards.com/resources/systems-reference-document" rel="noopener"
				>dnd.wizards.com/resources/systems-reference-document</a
			>. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International
			License available at
			<a href="https://creativecommons.org/licenses/by/4.0/legalcode" rel="noopener"
				>creativecommons.org/licenses/by/4.0/legalcode</a
			>.
		</p>
		<p class="small">
			Campaign Forge is 5E compatible. Built for your table, with love and pierogi-free code.
			<a href="/backup">Backup &amp; restore</a>
		</p>
	</div>
</footer>