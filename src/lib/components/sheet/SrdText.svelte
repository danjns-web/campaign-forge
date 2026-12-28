<script lang="ts">
	// Renders SRD rules text without injecting HTML.
	import { parseSrdText, type TextRun } from '#lib/core/srd-text.ts';

	let { text }: { text: string } = $props();
	const blocks = $derived(parseSrdText(text));
</script>

{#snippet line(runs: TextRun[])}
	{#each runs as r, i (i)}{#if r.strong}<strong>{r.text}</strong>{:else if r.em}<em>{r.text}</em>{:else}{r.text}{/if}{/each}
{/snippet}

<div class="srd small">
	{#each blocks as b, i (i)}
		{#if b.kind === 'heading'}
			<p class="head">{@render line(b.runs)}</p>
		{:else if b.kind === 'paragraph'}
			<p>{@render line(b.runs)}</p>
		{:else if b.kind === 'list'}
			<ul>
				{#each b.items as item, j (j)}<li>{@render line(item)}</li>{/each}
			</ul>
		{:else}
			<div class="scroll">
				<table>
					<thead><tr>{#each b.head as c, j (j)}<th>{@render line(c)}</th>{/each}</tr></thead>
					<tbody>
						{#each b.rows as row, j (j)}
							<tr>{#each row as c, k (k)}<td>{@render line(c)}</td>{/each}</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{/each}
</div>

<style>
	.srd {
		overflow-wrap: anywhere;
	}
	.head {
		font-family: var(--font-display);
		font-weight: 700;
		color: var(--gold);
		margin-top: 0.8rem;
	}
	ul {
		margin: 0.4rem 0;
		padding-left: 1.2rem;
	}
	.scroll {
		overflow-x: auto;
	}
	.scroll th,
	.scroll td {
		overflow-wrap: normal;
	}
</style>
