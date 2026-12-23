<script lang="ts">
	// The classic D&D statblock, on parchment. Shared by SRD monsters and
	// homebrew creatures so both read the same at the table.
	import type { StatblockProps } from '#lib/core/custom.ts';

	let { props, slottable = false }: { props: StatblockProps; slottable?: boolean } = $props();

	function abbrev(key: string): string {
		return key.toUpperCase();
	}
</script>

<div class="statblock" class:slottable>
	<h2 class="sb-name">{props.name}</h2>
	{#if props.metaLine}
		<p class="sb-meta">{props.metaLine}</p>
	{/if}
	<hr class="sb-rule" />
	{#if props.hpLine}
		<p class="sb-line"><strong>Hit Points</strong> {props.hpLine}</p>
	{/if}
	{#if props.acLine}
		<p class="sb-line"><strong>Armor Class</strong> {props.acLine}</p>
	{/if}
	{#if props.speedLine}
		<p class="sb-line"><strong>Speed</strong> {props.speedLine}</p>
	{/if}
	<hr class="sb-rule" />
	<div class="sb-abilities">
		{#each props.abilities as a (a.key)}
			<div class="sb-ability">
				<div class="ab-name">{abbrev(a.key)}</div>
				<div class="ab-score num">{a.score}</div>
				<div class="ab-mod num">({a.mod >= 0 ? '+' : ''}{a.mod})</div>
			</div>
		{/each}
	</div>
	<hr class="sb-rule" />
	{#if props.senses}
		<p class="sb-line"><strong>Senses</strong> {props.senses}</p>
	{/if}
	{#if props.languages}
		<p class="sb-line"><strong>Languages</strong> {props.languages}</p>
	{/if}
	{#each props.sections as s (s.heading)}
		<div class="sb-sect">{s.heading}</div>
		{#each s.items as it}
			{#if it.name}
				<p><span class="sb-action-name">{it.name}.</span> {it.text}</p>
			{:else}
				<p>{it.text}</p>
			{/if}
		{/each}
	{/each}
</div>