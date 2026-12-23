<script lang="ts">
	import {
		MAP_HEIGHT,
		MAP_WIDTH,
		isFogged,
		tokenStatusLabel,
		type BattleMap,
		type Cell,
		type VttToken
	} from '#lib/core/vtt.ts';

	let {
		map,
		tool,
		playerView,
		selectedTokenId,
		onCell,
		onMoveToken,
		onDeleteToken
	}: {
		map: BattleMap;
		tool: 'move' | 'fog' | 'reveal';
		playerView: boolean;
		selectedTokenId: string | null;
		onCell: (x: number, y: number) => void;
		onMoveToken: (id: string, dx: number, dy: number) => void;
		onDeleteToken: (id: string) => void;
	} = $props();

	const cells = $derived.by((): Cell[] => {
		const out: Cell[] = [];
		for (let y = 0; y < MAP_HEIGHT; y++) {
			for (let x = 0; x < MAP_WIDTH; x++) out.push({ x, y });
		}
		return out;
	});

	function tokenAt(x: number, y: number): VttToken | undefined {
		return map.tokens.find((token) => token.x === x && token.y === y);
	}

	function onCellKeydown(event: KeyboardEvent, x: number, y: number, token: VttToken | undefined) {
		if (playerView || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.key === 'Delete' || event.key === 'Backspace') {
			const id = token?.id ?? selectedTokenId;
			if (!id) return;
			event.preventDefault();
			onDeleteToken(id);
			return;
		}
		let dx = 0;
		let dy = 0;
		if (event.key === 'ArrowUp') dy = -1;
		else if (event.key === 'ArrowDown') dy = 1;
		else if (event.key === 'ArrowLeft') dx = -1;
		else if (event.key === 'ArrowRight') dx = 1;
		else return;
		// A focused token moves first; an empty focused square moves the selection.
		const id = token?.id ?? selectedTokenId;
		if (!id) return;
		event.preventDefault();
		onMoveToken(id, dx, dy);
	}
</script>

<div class="map-scroll">
	<div
		class="battle-grid"
		class:has-bg={!!map.background}
		role="group"
		aria-label="{map.name} battle map"
	>
		{#if map.background}
			<img class="map-bg" src={map.background} alt="" aria-hidden="true" draggable="false" />
		{/if}
		{#each cells as cell (cell.x + ',' + cell.y)}
			{@const token = tokenAt(cell.x, cell.y)}
			{@const fogged = isFogged(map, cell.x, cell.y)}
			{@const status = token ? tokenStatusLabel(token) : ''}
			<button
				type="button"
				class="map-cell"
				class:alt={(cell.x + cell.y) % 2 === 0}
				class:fogged
				class:player-fog={playerView && fogged}
				class:selected={token?.id === selectedTokenId}
				aria-label="Square {cell.x + 1}, {cell.y + 1}{token ? `, ${token.name}` : ''}{status ? `, ${status}` : ''}{fogged ? ', fogged' : ''}"
				disabled={playerView}
				onclick={() => onCell(cell.x, cell.y)}
				onkeydown={(event) => onCellKeydown(event, cell.x, cell.y, token)}
			>
				{#if token && (!playerView || !fogged)}
					<span class="map-token source-{token.source}" title={tokenStatusLabel(token) || token.name} aria-hidden="true">
						{token.name.trim().charAt(0).toUpperCase() || '?'}
					</span>
					{#if token.hp}
						<span class="map-hp num" aria-hidden="true">{token.hp.current}/{token.hp.max}</span>
					{/if}
					{#if token.conditions.length}
						<span class="map-cond-dot" aria-hidden="true"></span>
					{/if}
				{/if}
				{#if fogged}
					<span class="fog-mark" aria-hidden="true">{playerView ? 'hidden' : 'fog'}</span>
				{/if}
			</button>
		{/each}
	</div>
</div>

<style>
	.map-scroll {
		width: 100%;
		min-width: 0;
		max-width: 100%;
		overflow-x: auto;
		scrollbar-width: thin;
	}
	.battle-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(44px, 1fr));
		width: 100%;
		min-width: 380px;
		gap: 2px;
		padding: 6px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		background: var(--bg);
		overflow: hidden;
	}
	.map-bg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		z-index: 0;
		pointer-events: none;
		user-select: none;
	}
	.map-cell {
		position: relative;
		z-index: 1;
		min-width: 0;
		min-height: 44px;
		padding: 2px;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--panel-2);
		color: var(--text);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.map-cell.alt {
		background: var(--panel-3);
	}
	.battle-grid.has-bg .map-cell {
		background: rgba(38, 32, 49, 0.72);
	}
	.battle-grid.has-bg .map-cell.alt {
		background: rgba(47, 40, 57, 0.72);
	}
	.map-cell:hover:not(:disabled) {
		border-color: var(--gold-soft);
	}
	.map-cell:focus-visible {
		outline: 3px solid var(--gold-bright);
		outline-offset: -3px;
		z-index: 3;
	}
	.map-cell.fogged {
		background: #17131d;
		border-color: #4b3c55;
	}
	.map-cell.player-fog {
		background: #0d0b10;
		border-color: #2c2433;
	}
	.map-cell.selected {
		box-shadow: inset 0 0 0 2px var(--gold);
	}
	.map-token {
		width: 68%;
		max-width: 34px;
		aspect-ratio: 1;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.9rem;
		border: 2px solid var(--gold-soft);
		background: var(--gold-faint);
		color: var(--gold-bright);
		margin-bottom: 5px;
	}
	.map-token.source-monster,
	.map-token.source-custom {
		border-color: var(--crimson-soft);
		background: rgba(200, 82, 74, 0.16);
		color: #f0a49c;
	}
	.map-token.source-manual {
		border-color: var(--line-strong);
		background: var(--panel-3);
		color: var(--text);
	}
	.map-hp {
		position: absolute;
		left: 2px;
		right: 2px;
		bottom: 1px;
		font-size: 0.5rem;
		line-height: 1.15;
		text-align: center;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		pointer-events: none;
	}
	.map-cond-dot {
		position: absolute;
		top: 3px;
		right: 3px;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--gold-bright);
		box-shadow: 0 0 0 1px rgba(19, 16, 23, 0.8);
		pointer-events: none;
	}
	.fog-mark {
		position: absolute;
		right: 3px;
		bottom: 1px;
		font-size: 0.52rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--muted);
		pointer-events: none;
	}
</style>
