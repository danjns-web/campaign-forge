<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { getCampaign } from '#lib/stores/campaigns.svelte.ts';
	import { listCharacters } from '#lib/stores/characters.svelte.ts';
	import { listCustom } from '#lib/stores/custom.svelte.ts';
	import { loadCategory, type GenericEntry } from '#lib/core/srd.ts';
	import { searchItems } from '#lib/core/search.ts';
	import {
		clearVttStorageError,
		createMap,
		getVttStorageError,
		listMaps,
		removeMap,
		updateMap
	} from '#lib/stores/vtt.svelte.ts';
	import {
		DRAWING_COLOURS,
		MAX_MAP_SIZE,
		MIN_MAP_SIZE,
		SRD_CONDITIONS,
		TOKEN_SIZES,
		addDrawing,
		addToken,
		emptyMapHistory,
		eraseDrawingsAt,
		fogRectangle,
		isFogged,
		moveToken,
		paintFog,
		recordMapChange,
		redoMap,
		removeToken,
		resizeLoss,
		resizeMap,
		revealAll,
		setBackgroundAlign,
		setDrawingHidden,
		setFog,
		setGridVisible,
		setMapBackground,
		setTokenConditions,
		setTokenHp,
		setTokenImage,
		setTokenSize,
		toggleFog,
		toggleTokenCondition,
		tokenAt,
		undoMap,
		type BattleMap,
		type Cell,
		type MapDrawing,
		type MapHistory,
		type SrdCondition,
		type TokenDraft,
		type TokenSize
	} from '#lib/core/vtt.ts';
	import BattleMapView, { type MapTool } from '#lib/components/BattleMapView.svelte';
	import {
		imageFileError,
		prepareMapBackground,
		prepareTokenImage,
		readImageSize
	} from '#lib/components/vtt/image.ts';
	import Icon from '#lib/components/Icon.svelte';

	let selectedMapId = $state<string | null>(null);
	let campaignId = $state<string | null>(null);
	let newMapName = $state('');
	let newMapWidth = $state(8);
	let newMapHeight = $state(8);
	let tool = $state<MapTool>('move');
	let playerView = $state(false);
	let selectedTokenId = $state<string | null>(null);
	let selectedDrawingId = $state<string | null>(null);
	let drawingColour = $state<string>(DRAWING_COLOURS[0]);
	let hideNewDrawings = $state(false);
	let status = $state('');
	let monsters = $state<GenericEntry[]>([]);
	let monsterQuery = $state('');
	let addTab = $state<'party' | 'monsters' | 'homebrew' | 'manual'>('party');
	let manualName = $state('');
	let loadError = $state('');

	let historyByMap = $state<Record<string, MapHistory>>({});
	let hpCurrent = $state<string | number | null>('');
	let hpMax = $state<string | number | null>('');
	let hpTokenKey = '';
	let backgroundError = $state('');
	let backgroundBusy = $state(false);
	let backgroundInput = $state<HTMLInputElement | undefined>(undefined);
	let tokenImageError = $state('');
	let tokenImageBusy = $state(false);
	let tokenImageInput = $state<HTMLInputElement | undefined>(undefined);
	let resizeWidth = $state(8);
	let resizeHeight = $state(8);
	let alignSquare = $state(0);
	let alignX = $state(0);
	let alignY = $state(0);
	let alignKey = '';

	const campaign = $derived(campaignId ? (getCampaign(campaignId) ?? null) : null);
	const campaignMissing = $derived(!!campaignId && !campaign);
	const maps = $derived.by(() => {
		const all = listMaps();
		if (campaignId && !campaign) return [];
		return campaignId ? all.filter((map) => map.campaignId === campaignId) : all;
	});
	const selectedMap = $derived(maps.find((map) => map.id === selectedMapId) ?? maps[0] ?? null);
	const selectedToken = $derived(
		selectedMap?.tokens.find((token) => token.id === selectedTokenId) ?? null
	);
	const selectedDrawing = $derived(
		selectedMap?.drawings.find((drawing) => drawing.id === selectedDrawingId) ?? null
	);
	const selectedHistory = $derived(
		selectedMap ? (historyByMap[selectedMap.id] ?? emptyMapHistory()) : emptyMapHistory()
	);
	const canUndo = $derived(selectedHistory.past.length > 0);
	const canRedo = $derived(selectedHistory.future.length > 0);
	const characters = $derived(listCharacters());
	const homebrew = $derived(listCustom().filter((entry) => entry.kind !== 'item'));
	const partyCharacters = $derived.by(() => {
		const all = listCharacters();
		return campaign ? all.filter((character) => campaign.characterIds.includes(character.id)) : all;
	});
	const monsterHits = $derived(
		searchItems(monsters, monsterQuery, { name: (monster) => monster.name, limit: 12 })
	);

	$effect(() => {
		campaignId = page.url.searchParams.get('campaign');
	});
	$effect(() => {
		if (!maps.some((map) => map.id === selectedMapId)) {
			selectedMapId = maps[0]?.id ?? null;
		}
	});
	$effect(() => {
		if (selectedMap && selectedTokenId && !selectedMap.tokens.some((t) => t.id === selectedTokenId)) {
			selectedTokenId = null;
		}
		if (
			selectedMap &&
			selectedDrawingId &&
			!selectedMap.drawings.some((drawing) => drawing.id === selectedDrawingId)
		) {
			selectedDrawingId = null;
		}
	});
	$effect(() => {
		const token = selectedToken;
		const key = token ? `${token.id}:${token.hp?.current ?? ''}:${token.hp?.max ?? ''}` : '';
		if (key === hpTokenKey) return;
		hpTokenKey = key;
		hpCurrent = token?.hp ? String(token.hp.current) : '';
		hpMax = token?.hp ? String(token.hp.max) : '';
	});
	$effect(() => {
		const map = selectedMap;
		if (!map) return;
		resizeWidth = map.width;
		resizeHeight = map.height;
		const key = `${map.id}:${map.bgSquareSize}:${map.bgOffsetX}:${map.bgOffsetY}:${map.background ?? ''}`;
		if (key === alignKey) return;
		alignKey = key;
		alignSquare = map.bgSquareSize;
		alignX = map.bgOffsetX;
		alignY = map.bgOffsetY;
	});

	onMount(() => {
		const cid = page.url.searchParams.get('campaign');
		if (!cid && listMaps().length === 0) createMap('Battle map');
		loadCategory('monsters')
			.then((data) => (monsters = data.results))
			.catch((error) => {
				loadError = error instanceof Error ? error.message : String(error);
			});
	});

	function historyFor(id: string): MapHistory {
		return historyByMap[id] ?? emptyMapHistory();
	}

	function applyMapChange(fn: (map: BattleMap) => BattleMap): BattleMap | undefined {
		const map = selectedMap;
		if (!map) return undefined;
		clearVttStorageError();
		const next = updateMap(map.id, fn);
		if (!next || next === map) return next;
		historyByMap = {
			...historyByMap,
			[map.id]: recordMapChange(historyFor(map.id), map)
		};
		return next;
	}

	function parseSize(value: string | number | null, fallback: number): number {
		const parsed = typeof value === 'number' ? value : Number(value);
		if (!Number.isFinite(parsed)) return fallback;
		return Math.max(MIN_MAP_SIZE, Math.min(MAX_MAP_SIZE, Math.round(parsed)));
	}

	function createNewMap() {
		if (campaignMissing) return;
		const width = parseSize(newMapWidth, 8);
		const height = parseSize(newMapHeight, 8);
		const map = createMap(newMapName || 'Battle map', campaignId, width, height);
		newMapName = '';
		selectedMapId = map.id;
		selectedTokenId = null;
		selectedDrawingId = null;
		backgroundError = '';
		status = `Created ${map.name}, ${map.width} by ${map.height} squares.`;
	}

	function selectMap(id: string) {
		selectedMapId = id;
		selectedTokenId = null;
		selectedDrawingId = null;
		backgroundError = '';
		status = '';
	}

	function deleteSelectedMap() {
		const map = selectedMap;
		if (!map || !confirm(`Delete battle map "${map.name}"? Tokens and fog on this device will be removed.`)) return;
		removeMap(map.id);
		const { [map.id]: _removed, ...rest } = historyByMap;
		historyByMap = rest;
		selectedMapId = null;
		selectedTokenId = null;
		status = 'Battle map deleted.';
	}

	function setTool(next: MapTool) {
		if (playerView) return;
		tool = next;
		status = '';
	}

	function togglePlayerView() {
		playerView = !playerView;
		status = playerView
			? 'Player view hides fogged squares, tokens on them, and drawings marked hidden.'
			: 'DM view: editing is available again.';
	}

	function undoLastChange() {
		const map = selectedMap;
		if (!map || playerView) return;
		const step = undoMap(historyFor(map.id), map);
		if (!step) {
			status = 'Nothing to undo.';
			return;
		}
		clearVttStorageError();
		updateMap(map.id, () => step.map);
		historyByMap = { ...historyByMap, [map.id]: step.history };
		if (selectedTokenId && !step.map.tokens.some((token) => token.id === selectedTokenId)) {
			selectedTokenId = null;
		}
		status = 'Undid the last map change.';
	}

	function redoLastChange() {
		const map = selectedMap;
		if (!map || playerView) return;
		const step = redoMap(historyFor(map.id), map);
		if (!step) {
			status = 'Nothing to redo.';
			return;
		}
		clearVttStorageError();
		updateMap(map.id, () => step.map);
		historyByMap = { ...historyByMap, [map.id]: step.history };
		if (selectedTokenId && !step.map.tokens.some((token) => token.id === selectedTokenId)) {
			selectedTokenId = null;
		}
		status = 'Redid the last map change.';
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (playerView || !(event.ctrlKey || event.metaKey) || event.altKey) return;
		const target = event.target;
		if (
			target instanceof HTMLElement &&
			target.closest('input, textarea, select, [contenteditable="true"]')
		) {
			return;
		}
		if (event.key.toLowerCase() !== 'z') return;
		event.preventDefault();
		if (event.shiftKey) redoLastChange();
		else undoLastChange();
	}

	function onCell(x: number, y: number) {
		const map = selectedMap;
		if (!map || playerView) return;
		if (tool === 'fog') {
			const wasFogged = isFogged(map, x, y);
			applyMapChange((current) => toggleFog(current, x, y));
			status = wasFogged ? `Revealed square ${x + 1}, ${y + 1}.` : `Fogged square ${x + 1}, ${y + 1}.`;
			return;
		}
		if (tool === 'reveal') {
			applyMapChange((current) => setFog(current, x, y, false));
			status = `Revealed square ${x + 1}, ${y + 1}.`;
			return;
		}

		const clicked = tokenAt(map, x, y);
		if (clicked) {
			selectedTokenId = clicked.id;
			selectedDrawingId = null;
			status = `Selected ${clicked.name}. Drag it, or click an empty square to move it.`;
			return;
		}
		if (!selectedToken) {
			status = 'Select a token first, then click an empty square.';
			return;
		}
		const next = applyMapChange((current) => moveToken(current, selectedToken.id, x, y));
		const moved = next?.tokens.find((token) => token.id === selectedToken.id);
		status =
			moved?.x === x && moved.y === y
				? `Moved ${moved.name} to square ${x + 1}, ${y + 1}.`
				: 'That square is occupied, or the token does not fit there.';
	}

	function dropToken(id: string, x: number, y: number) {
		const token = selectedMap?.tokens.find((entry) => entry.id === id);
		if (!token) return;
		selectedTokenId = id;
		const next = applyMapChange((current) => moveToken(current, id, x, y));
		const moved = next?.tokens.find((entry) => entry.id === id);
		status =
			moved && (moved.x !== token.x || moved.y !== token.y)
				? `Moved ${moved.name} to square ${moved.x + 1}, ${moved.y + 1}.`
				: 'That move is blocked by the map edge or another token.';
	}

	function paintFogCells(cells: Cell[], hidden: boolean) {
		applyMapChange((current) => paintFog(current, cells, hidden));
		status = hidden ? `Fogged ${cells.length} squares.` : `Revealed ${cells.length} squares.`;
	}

	function paintFogRect(x0: number, y0: number, x1: number, y1: number, hidden: boolean) {
		applyMapChange((current) => fogRectangle(current, x0, y0, x1, y1, hidden));
		status = hidden ? 'Fogged a rectangle of squares.' : 'Revealed a rectangle of squares.';
	}

	function addMapDrawing(drawing: MapDrawing) {
		const next = applyMapChange((current) => addDrawing(current, drawing));
		if (!next || next.drawings.length === (selectedMap?.drawings.length ?? 0)) {
			status = 'Could not add that drawing. The map may already hold the limit.';
			return;
		}
		selectedDrawingId = drawing.id;
		status =
			drawing.kind === 'ruler'
				? 'Saved the ruler measurement.'
				: 'Added a drawing. Use Undo to remove it.';
	}

	function eraseAt(x: number, y: number) {
		const before = selectedMap?.drawings.length ?? 0;
		const next = applyMapChange((current) => eraseDrawingsAt(current, x, y));
		if (next && next.drawings.length < before) status = 'Erased a drawing.';
	}

	function addDraft(draft: TokenDraft) {
		const map = selectedMap;
		if (!map) return;
		const before = map.tokens.length;
		const next = applyMapChange((current) => addToken(current, draft));
		if (!next || next.tokens.length === before) {
			status = 'The map is full. Remove a token before adding another.';
			return;
		}
		const added = next.tokens[next.tokens.length - 1];
		selectedTokenId = added.id;
		status = `Added ${added.name} on square ${added.x + 1}, ${added.y + 1}.`;
	}

	function addCharacter(id: string) {
		const character = characters.find((entry) => entry.id === id);
		if (!character) return;
		addDraft({
			name: character.draft.name || 'Unnamed',
			source: 'character',
			refId: character.id
		});
	}

	function addMonster(slug: string) {
		const monster = monsters.find((entry) => entry.slug === slug);
		if (!monster) return;
		addDraft({ name: monster.name, source: 'monster', refId: monster.slug });
	}

	function addHomebrew(id: string) {
		const entry = homebrew.find((item) => item.id === id);
		if (!entry) return;
		addDraft({ name: entry.name, source: 'custom', refId: entry.id });
	}

	function addManual() {
		if (!manualName.trim()) return;
		addDraft({ name: manualName, source: 'manual', refId: null });
		manualName = '';
	}

	function selectToken(id: string, name: string) {
		selectedTokenId = id;
		selectedDrawingId = null;
		if (!playerView) tool = 'move';
		status = `Selected ${name}.`;
	}

	function removeTokenFromMap(id: string) {
		const token = selectedMap?.tokens.find((entry) => entry.id === id);
		if (!token) return;
		applyMapChange((current) => removeToken(current, id));
		if (selectedTokenId === id) selectedTokenId = null;
		status = `Removed ${token.name}. Use Undo to restore it.`;
	}

	function moveTokenById(id: string, dx: number, dy: number) {
		const map = selectedMap;
		if (!map || playerView) return;
		const token = map.tokens.find((entry) => entry.id === id);
		if (!token) return;
		selectedTokenId = id;
		const next = applyMapChange((current) => moveToken(current, token.id, token.x + dx, token.y + dy));
		const moved = next?.tokens.find((entry) => entry.id === token.id);
		status =
			moved && (moved.x !== token.x || moved.y !== token.y)
				? `Moved ${moved.name} to square ${moved.x + 1}, ${moved.y + 1}.`
				: 'That move is blocked by the map edge or another token.';
	}

	function moveSelected(dx: number, dy: number) {
		if (!selectedToken) return;
		moveTokenById(selectedToken.id, dx, dy);
	}

	function revealAllMap() {
		if (!selectedMap || playerView) return;
		applyMapChange((current) => revealAll(current));
		status = 'Revealed the whole map.';
	}

	function parseHpField(value: string | number | null): number | null {
		if (value === null) return null;
		if (typeof value === 'string' && value.trim() === '') return null;
		const parsed = typeof value === 'number' ? value : Number(value);
		return Number.isFinite(parsed) ? Math.round(parsed) : null;
	}

	function applyHp() {
		const token = selectedToken;
		if (!token) return;
		const max = parseHpField(hpMax);
		if (max === null || max < 1) {
			status = 'Enter a max HP of 1 or more.';
			return;
		}
		const current = parseHpField(hpCurrent) ?? max;
		if (current < 0) {
			status = 'Enter current HP of 0 or more.';
			return;
		}
		const next = applyMapChange((map) => setTokenHp(map, token.id, { current, max }));
		const updated = next?.tokens.find((entry) => entry.id === token.id);
		status = updated?.hp
			? `Set ${updated.name} to ${updated.hp.current}/${updated.hp.max} HP.`
			: 'Could not update HP.';
	}

	function clearHp() {
		const token = selectedToken;
		if (!token) return;
		applyMapChange((map) => setTokenHp(map, token.id, null));
		status = `Cleared HP on ${token.name}.`;
	}

	function toggleCondition(condition: SrdCondition) {
		const token = selectedToken;
		if (!token) return;
		const adding = !token.conditions.includes(condition);
		applyMapChange((map) => toggleTokenCondition(map, token.id, condition));
		status = `${adding ? 'Added' : 'Removed'} ${condition} ${adding ? 'to' : 'from'} ${token.name}.`;
	}

	function clearConditions() {
		const token = selectedToken;
		if (!token) return;
		applyMapChange((map) => setTokenConditions(map, token.id, []));
		status = `Cleared conditions on ${token.name}.`;
	}

	function changeTokenSize(size: TokenSize) {
		const token = selectedToken;
		if (!token) return;
		const next = applyMapChange((map) => setTokenSize(map, token.id, size));
		const updated = next?.tokens.find((entry) => entry.id === token.id);
		status =
			updated?.size === size
				? `Set ${token.name} to ${size}.`
				: 'That size does not fit here without overlapping another token or the map edge.';
	}

	async function onTokenImageFile(files: FileList | null) {
		const file = files?.[0];
		const token = selectedToken;
		if (!file || !token) return;
		tokenImageError = '';
		const fileError = imageFileError(file);
		if (fileError) {
			tokenImageError = fileError;
			if (tokenImageInput) tokenImageInput.value = '';
			return;
		}
		tokenImageBusy = true;
		try {
			const dataUrl = await prepareTokenImage(file);
			applyMapChange((current) => setTokenImage(current, token.id, dataUrl));
			if (getVttStorageError()) {
				tokenImageError = getVttStorageError() ?? 'Could not save that image.';
			} else {
				status = `Set a portrait for ${token.name}. The image stays in this browser. Token images must stay under 80 KB after resizing.`;
			}
		} catch (error) {
			tokenImageError = error instanceof Error ? error.message : String(error);
		} finally {
			tokenImageBusy = false;
			if (tokenImageInput) tokenImageInput.value = '';
		}
	}

	function clearTokenImage() {
		const token = selectedToken;
		if (!token?.image) return;
		applyMapChange((current) => setTokenImage(current, token.id, null));
		tokenImageError = '';
		status = `Removed the portrait from ${token.name}.`;
	}

	async function onBackgroundFile(files: FileList | null) {
		const file = files?.[0];
		if (!file) return;
		backgroundError = '';
		const fileError = imageFileError(file);
		if (fileError) {
			backgroundError = fileError;
			if (backgroundInput) backgroundInput.value = '';
			return;
		}
		backgroundBusy = true;
		try {
			const dataUrl = await prepareMapBackground(file);
			const size = await readImageSize(dataUrl);
			const map = selectedMap;
			if (!map) return;
			applyMapChange((current) => {
				const withBg = setMapBackground(current, dataUrl);
				return setBackgroundAlign(withBg, {
					bgSquareSize: size.width / current.width,
					bgOffsetX: 0,
					bgOffsetY: 0
				});
			});
			if (getVttStorageError()) {
				backgroundError = getVttStorageError() ?? 'Could not save that image.';
			} else {
				status = 'Map image set. Adjust square size and offset if the printed grid does not line up.';
			}
		} catch (error) {
			backgroundError = error instanceof Error ? error.message : String(error);
		} finally {
			backgroundBusy = false;
			if (backgroundInput) backgroundInput.value = '';
		}
	}

	function removeBackground() {
		const map = selectedMap;
		if (!map?.background) return;
		applyMapChange((current) => setMapBackground(current, null));
		backgroundError = '';
		status = 'Map image removed.';
	}

	function applyAlign() {
		applyMapChange((current) =>
			setBackgroundAlign(current, {
				bgSquareSize: Number(alignSquare) || 0,
				bgOffsetX: Number(alignX) || 0,
				bgOffsetY: Number(alignY) || 0
			})
		);
		status = 'Updated the map image alignment.';
	}

	function toggleGrid() {
		const map = selectedMap;
		if (!map || playerView) return;
		applyMapChange((current) => setGridVisible(current, !current.gridVisible));
		status = map.gridVisible ? 'Hid the grid.' : 'Showed the grid.';
	}

	function applyResize() {
		const map = selectedMap;
		if (!map || playerView) return;
		const width = parseSize(resizeWidth, map.width);
		const height = parseSize(resizeHeight, map.height);
		if (width === map.width && height === map.height) {
			status = 'The map is already that size.';
			return;
		}
		const loss = resizeLoss(map, width, height);
		if (loss.tokens.length || loss.fog.length || loss.drawings.length) {
			const parts: string[] = [];
			if (loss.tokens.length) {
				parts.push(
					`${loss.tokens.length} token${loss.tokens.length === 1 ? '' : 's'} (${loss.tokens.map((token) => token.name).join(', ')})`
				);
			}
			if (loss.fog.length) {
				parts.push(`${loss.fog.length} fogged square${loss.fog.length === 1 ? '' : 's'}`);
			}
			if (loss.drawings.length) {
				parts.push(`${loss.drawings.length} drawing${loss.drawings.length === 1 ? '' : 's'}`);
			}
			const ok = confirm(
				`Shrinking this map to ${width} by ${height} will remove ${parts.join(', ')} that fall outside the new edge. Continue?`
			);
			if (!ok) {
				resizeWidth = map.width;
				resizeHeight = map.height;
				status = 'Map size left unchanged.';
				return;
			}
		}
		applyMapChange((current) => resizeMap(current, width, height));
		status = `Map size is now ${width} by ${height} squares.`;
	}

	function toggleSelectedDrawingHidden() {
		const drawing = selectedDrawing;
		if (!drawing) return;
		applyMapChange((current) => setDrawingHidden(current, drawing.id, !drawing.hidden));
		status = drawing.hidden ? 'Players can see that drawing again.' : 'Hid that drawing from players.';
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<svelte:head>
	<title>{selectedMap?.name ?? 'Battle table'} - Campaign Forge</title>
</svelte:head>

<div class="page-head vtt-head">
	<div>
		<h1>Battle table</h1>
		<p class="sub">A grid map for tokens, fog and drawings. Saved on this device.</p>
	</div>
	{#if campaign}
		<a class="btn btn-sm btn-ghost" href="/campaigns/{campaign.id}">
			<Icon name="back" size={15} /> {campaign.name}
		</a>
	{/if}
</div>

{#if campaignMissing}
	<div class="card">
		<p class="error">Campaign not found on this device.</p>
		<a href="/campaigns">Back to campaigns</a>
	</div>
{:else}
	<div class="card map-picker">
		<div class="sect">Battle maps</div>
		<div class="create-grid">
			<input
				class="input"
				type="text"
				placeholder="New map name, e.g. The old mill"
				aria-label="New battle map name"
				bind:value={newMapName}
			/>
			<label>
				Width
				<input
					class="input"
					type="number"
					min={MIN_MAP_SIZE}
					max={MAX_MAP_SIZE}
					aria-label="New map width in squares"
					bind:value={newMapWidth}
				/>
			</label>
			<label>
				Height
				<input
					class="input"
					type="number"
					min={MIN_MAP_SIZE}
					max={MAX_MAP_SIZE}
					aria-label="New map height in squares"
					bind:value={newMapHeight}
				/>
			</label>
			<button class="btn btn-primary" onclick={createNewMap} disabled={campaignMissing}>
				<Icon name="plus" size={16} /> Create map
			</button>
		</div>
		<p class="muted small">Maps can be 4 to 60 squares on each side. Older 8 by 8 maps still open as they were.</p>
		{#if maps.length > 0}
			<div class="map-list">
				{#each maps as map (map.id)}
					<div class="map-row">
						<button
							class="btn btn-sm map-open"
							class:on={selectedMap?.id === map.id}
							aria-pressed={selectedMap?.id === map.id}
							onclick={() => selectMap(map.id)}
						>{map.name}</button
						>
						<span class="muted small num"
							>{map.width} by {map.height} · {map.tokens.length} tokens · {map.fog.length} fogged</span
						>
					</div>
				{/each}
			</div>
		{:else}
			<p class="muted small">No battle maps yet. Create one above.</p>
		{/if}
	</div>

	{#if selectedMap}
		<div class="vtt-layout">
			<div class="card map-panel">
				<div class="row map-title">
					<div>
						<h2>{selectedMap.name}</h2>
						<p class="muted small">
							{selectedMap.width} by {selectedMap.height} squares · {selectedMap.tokens.length} tokens · {selectedMap.fog.length} fogged squares
						</p>
					</div>
					<button
						class="btn btn-sm btn-danger"
						aria-label={`Delete ${selectedMap.name}`}
						onclick={deleteSelectedMap}
					>
						<Icon name="trash" size={15} /> Delete map
					</button>
				</div>

				<div class="tool-wrap" role="group" aria-label="Map tools">
					<button class="btn btn-sm" class:on={tool === 'move'} aria-pressed={tool === 'move'} disabled={playerView} onclick={() => setTool('move')}>Move token</button>
					<button class="btn btn-sm" class:on={tool === 'fog'} aria-pressed={tool === 'fog'} disabled={playerView} onclick={() => setTool('fog')}>Fog</button>
					<button class="btn btn-sm" class:on={tool === 'fogBrush'} aria-pressed={tool === 'fogBrush'} disabled={playerView} onclick={() => setTool('fogBrush')}>Fog brush</button>
					<button class="btn btn-sm" class:on={tool === 'fogRect'} aria-pressed={tool === 'fogRect'} disabled={playerView} onclick={() => setTool('fogRect')}>Fog rectangle</button>
					<button class="btn btn-sm" class:on={tool === 'reveal'} aria-pressed={tool === 'reveal'} disabled={playerView} onclick={() => setTool('reveal')}>Reveal</button>
					<button class="btn btn-sm" class:on={tool === 'ruler'} aria-pressed={tool === 'ruler'} disabled={playerView} onclick={() => setTool('ruler')}>Ruler</button>
					<button class="btn btn-sm" class:on={tool === 'draw'} aria-pressed={tool === 'draw'} disabled={playerView} onclick={() => setTool('draw')}>Draw</button>
					<button class="btn btn-sm" class:on={tool === 'rect'} aria-pressed={tool === 'rect'} disabled={playerView} onclick={() => setTool('rect')}>Rectangle</button>
					<button class="btn btn-sm" class:on={tool === 'circle'} aria-pressed={tool === 'circle'} disabled={playerView} onclick={() => setTool('circle')}>Circle</button>
					<button class="btn btn-sm" class:on={tool === 'text'} aria-pressed={tool === 'text'} disabled={playerView} onclick={() => setTool('text')}>Text</button>
					<button class="btn btn-sm" class:on={tool === 'erase'} aria-pressed={tool === 'erase'} disabled={playerView} onclick={() => setTool('erase')}>Eraser</button>
				</div>
				<div class="row view-row">
					<button
						class="btn btn-sm view-toggle"
						class:on={playerView}
						aria-pressed={playerView}
						onclick={togglePlayerView}
					>{playerView ? 'DM view' : 'Player view'}</button
					>
					<button class="btn btn-sm" disabled={playerView} onclick={revealAllMap}>Reveal all fog</button>
					<button class="btn btn-sm" disabled={playerView || !canUndo} onclick={undoLastChange}>Undo</button>
					<button class="btn btn-sm" disabled={playerView || !canRedo} onclick={redoLastChange}>Redo</button>
					<button class="btn btn-sm" disabled={playerView} onclick={toggleGrid}>
						{selectedMap.gridVisible ? 'Hide grid' : 'Show grid'}
					</button>
				</div>

				<BattleMapView
					map={selectedMap}
					{tool}
					{playerView}
					selectedTokenId={selectedTokenId}
					selectedDrawingId={selectedDrawingId}
					{drawingColour}
					{hideNewDrawings}
					{onCell}
					onMoveToken={moveTokenById}
					onDropToken={dropToken}
					onDeleteToken={removeTokenFromMap}
					onPaintFog={paintFogCells}
					onFogRect={paintFogRect}
					onAddDrawing={addMapDrawing}
					onEraseAt={eraseAt}
					onSelectDrawing={(id) => (selectedDrawingId = id)}
				/>
				<p class="small muted table-help">
					{#if playerView}
						Player view hides fogged squares, tokens on them, and drawings marked hidden. Switch to DM view to edit.
					{:else}
						Drag the map to pan, pinch or use the wheel to zoom. Drag a token to move it, or select a token and
						click a square. Arrow buttons and arrow keys still move the selected token. Delete or Backspace
						removes the focused token. Ctrl or Cmd+Z undoes changes.
					{/if}
				</p>
				{#if getVttStorageError()}
					<p class="error small" role="alert">{getVttStorageError()}</p>
				{/if}
				{#if status}
					<p class="status" aria-live="polite">{status}</p>
				{/if}

				<div class="map-settings">
					<div class="draw-opts">
						<label>
							Drawing colour
							<select class="input" bind:value={drawingColour} disabled={playerView} aria-label="Drawing colour">
								<option value="#d9a648">Gold</option>
								<option value="#f1ead9">Parchment</option>
								<option value="#c8524a">Crimson</option>
								<option value="#8fb573">Moss</option>
								<option value="#7aa2d6">Blue</option>
							</select>
						</label>
						<label class="check">
							<input type="checkbox" bind:checked={hideNewDrawings} disabled={playerView} />
							Hide new drawings from players
						</label>
					</div>

					<div class="resize-row">
						<label>
							Width
							<input class="input" type="number" min={MIN_MAP_SIZE} max={MAX_MAP_SIZE} aria-label="Map width in squares" bind:value={resizeWidth} disabled={playerView} />
						</label>
						<label>
							Height
							<input class="input" type="number" min={MIN_MAP_SIZE} max={MAX_MAP_SIZE} aria-label="Map height in squares" bind:value={resizeHeight} disabled={playerView} />
						</label>
						<button class="btn btn-sm" disabled={playerView} onclick={applyResize}>Change map size</button>
					</div>

					<div class="row map-bg-row">
						<button
							class="btn btn-sm"
							disabled={playerView || backgroundBusy}
							onclick={() => backgroundInput?.click()}
						>
							<Icon name="upload" size={15} />
							{backgroundBusy ? 'Preparing image…' : selectedMap.background ? 'Change map image' : 'Set map image'}
						</button>
						{#if selectedMap.background}
							<button class="btn btn-sm btn-ghost" disabled={playerView} onclick={removeBackground}>
								Remove map image
							</button>
						{/if}
						<input
							bind:this={backgroundInput}
							type="file"
							accept="image/png,image/jpeg,image/webp"
							aria-label="Choose map background image"
							style="display:none"
							onchange={(event) => onBackgroundFile((event.target as HTMLInputElement).files)}
						/>
					</div>
					{#if selectedMap.background}
						<div class="align-row">
							<label>
								Square size
								<input class="input" type="number" min="0" step="0.1" aria-label="Background square size" bind:value={alignSquare} disabled={playerView} />
							</label>
							<label>
								Offset X
								<input class="input" type="number" step="0.1" aria-label="Background offset X" bind:value={alignX} disabled={playerView} />
							</label>
							<label>
								Offset Y
								<input class="input" type="number" step="0.1" aria-label="Background offset Y" bind:value={alignY} disabled={playerView} />
							</label>
							<button class="btn btn-sm" disabled={playerView} onclick={applyAlign}>Align grid</button>
						</div>
						<p class="small faint">
							Square size is the image pixels that make one grid square. Offset shifts the image in squares.
						</p>
					{/if}
					{#if backgroundError}
						<p class="error small" role="alert">{backgroundError}</p>
					{/if}
					<p class="small faint bg-note">
						Optional map images stay in this browser, resized to fit. Use art you own or have permission to use.
						Images must stay under 12 MB before resizing.
					</p>
				</div>

				{#if selectedDrawing}
					<div class="selected-token">
						<div class="sect">Selected drawing</div>
						<p class="muted small">{selectedDrawing.kind}{selectedDrawing.hidden ? ', hidden from players' : ''}</p>
						<button class="btn btn-sm" disabled={playerView} onclick={toggleSelectedDrawingHidden}>
							{selectedDrawing.hidden ? 'Show to players' : 'Hide from players'}
						</button>
					</div>
				{/if}

				{#if selectedToken}
					<div class="selected-token">
						<div class="sect">Selected token</div>
						<strong>{selectedToken.name}</strong>
						<p class="muted small num">
							Square {selectedToken.x + 1}, {selectedToken.y + 1} · {selectedToken.source} · {selectedToken.size}
						</p>
						<div class="row move-controls">
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} up" onclick={() => moveSelected(0, -1)}>↑</button>
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} left" onclick={() => moveSelected(-1, 0)}>←</button>
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} right" onclick={() => moveSelected(1, 0)}>→</button>
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} down" onclick={() => moveSelected(0, 1)}>↓</button>
						</div>

						<label>
							Token size
							<select
								class="input"
								aria-label="Size for {selectedToken.name}"
								value={selectedToken.size}
								disabled={playerView}
								onchange={(event) => changeTokenSize((event.target as HTMLSelectElement).value as TokenSize)}
							>
								{#each TOKEN_SIZES as size (size)}
									<option value={size}>{size}</option>
								{/each}
							</select>
						</label>

						<div class="row map-bg-row">
							<button class="btn btn-sm" disabled={playerView || tokenImageBusy} onclick={() => tokenImageInput?.click()}>
								{tokenImageBusy ? 'Preparing portrait…' : selectedToken.image ? 'Change token image' : 'Set token image'}
							</button>
							{#if selectedToken.image}
								<button class="btn btn-sm btn-ghost" disabled={playerView} onclick={clearTokenImage}>Remove token image</button>
							{/if}
							<input
								bind:this={tokenImageInput}
								type="file"
								accept="image/png,image/jpeg,image/webp"
								aria-label="Choose token image"
								style="display:none"
								onchange={(event) => onTokenImageFile((event.target as HTMLInputElement).files)}
							/>
						</div>
						<p class="small faint">Token images are resized in the browser. After resizing they must stay under 80 KB.</p>
						{#if tokenImageError}
							<p class="error small" role="alert">{tokenImageError}</p>
						{/if}

						<div class="sect token-sect">Token HP</div>
						<div class="hp-editor">
							<label>
								Current
								<input class="input" type="number" min="0" bind:value={hpCurrent} aria-label="Current HP for {selectedToken.name}" />
							</label>
							<label>
								Max
								<input class="input" type="number" min="1" bind:value={hpMax} aria-label="Max HP for {selectedToken.name}" />
							</label>
							<button class="btn btn-sm" onclick={applyHp}>Set HP</button>
							{#if selectedToken.hp}
								<button class="btn btn-sm btn-ghost" onclick={clearHp}>Clear HP</button>
							{/if}
						</div>

						<div class="sect token-sect">SRD conditions</div>
						<div class="cond-grid" role="group" aria-label="Conditions for {selectedToken.name}">
							{#each SRD_CONDITIONS as condition (condition)}
								<button
									class="cond-chip"
									class:on={selectedToken.conditions.includes(condition)}
									aria-pressed={selectedToken.conditions.includes(condition)}
									onclick={() => toggleCondition(condition)}>{condition}</button
								>
							{/each}
						</div>
						{#if selectedToken.conditions.length}
							<button class="btn btn-sm btn-ghost" onclick={clearConditions}>Clear conditions</button>
						{/if}

						<div class="token-actions">
							<button class="btn btn-sm btn-danger" onclick={() => removeTokenFromMap(selectedToken.id)}>Remove token</button>
						</div>
					</div>
				{/if}
			</div>

			<div class="card token-panel">
				<div class="sect">Add tokens</div>
				<div class="seg token-tabs" role="group" aria-label="Token source">
					<button class:on={addTab === 'party'} aria-pressed={addTab === 'party'} onclick={() => (addTab = 'party')}>Party</button>
					<button class:on={addTab === 'monsters'} aria-pressed={addTab === 'monsters'} onclick={() => (addTab = 'monsters')}>SRD monsters</button>
					<button class:on={addTab === 'homebrew'} aria-pressed={addTab === 'homebrew'} onclick={() => (addTab = 'homebrew')}>Homebrew</button>
					<button class:on={addTab === 'manual'} aria-pressed={addTab === 'manual'} onclick={() => (addTab = 'manual')}>Manual</button>
				</div>

				{#if addTab === 'party'}
					{#if partyCharacters.length === 0}
						<p class="muted small">
							No characters in this party yet.
							{#if campaign}<a href="/campaigns/{campaign.id}">Add them to the campaign</a>.{:else}<a href="/characters/new">Build a character</a>.{/if}
						</p>
					{:else}
						{#each partyCharacters as character (character.id)}
							<div class="token-add-row">
								<span>{character.draft.name || 'Unnamed'} <span class="faint small">lv {character.draft.level} {character.draft.className}</span></span>
								<button class="btn btn-sm" aria-label="Add {character.draft.name || 'Unnamed'} token" onclick={() => addCharacter(character.id)}>Add</button>
							</div>
						{/each}
					{/if}
				{:else if addTab === 'monsters'}
					{#if loadError}
						<p class="error">Could not load SRD monsters: {loadError}</p>
					{:else}
						<input class="input" type="search" placeholder="Search SRD monsters…" aria-label="Search SRD monsters for tokens" bind:value={monsterQuery} />
						<div class="token-results">
							{#each monsterHits as monster (monster.slug)}
								<div class="token-add-row">
									<span>{monster.name}</span>
									<button class="btn btn-sm" aria-label="Add {monster.name} token" onclick={() => addMonster(monster.slug)}>Add</button>
								</div>
							{/each}
							{#if monsterHits.length === 0}<p class="muted small">No monsters match "{monsterQuery}".</p>{/if}
						</div>
					{/if}
				{:else if addTab === 'homebrew'}
					{#if homebrew.length === 0}
						<p class="muted small">No homebrew monsters or NPCs yet. <a href="/homebrew/editor?kind=monster">Create one</a>.</p>
					{:else}
						{#each homebrew as entry (entry.id)}
							<div class="token-add-row">
								<span>{entry.name} <span class="faint small">{entry.kind}</span></span>
								<button class="btn btn-sm" aria-label="Add {entry.name} token" onclick={() => addHomebrew(entry.id)}>Add</button>
							</div>
						{/each}
					{/if}
				{:else}
					<div class="row manual-row">
						<input class="input" type="text" placeholder="Token name" aria-label="Manual token name" bind:value={manualName} />
						<button class="btn btn-sm" disabled={!manualName.trim()} onclick={addManual}>Add token</button>
					</div>
				{/if}
			</div>
		</div>

		<div class="card token-list">
			<div class="sect">Tokens on map</div>
			{#if selectedMap.tokens.length === 0}
				<p class="muted small">No tokens yet. Add a character, monster, homebrew creature or manual token.</p>
			{:else}
				{#each selectedMap.tokens as token (token.id)}
					<div class="token-row">
						<button
							class="btn btn-sm token-select"
							class:on={selectedTokenId === token.id}
							aria-pressed={selectedTokenId === token.id}
							onclick={() => selectToken(token.id, token.name)}
						>{token.name}</button
						>
						<span class="muted small num">square {token.x + 1}, {token.y + 1} · {token.size}</span>
						{#if token.hp}
							<span class="badge badge-gold num">HP {token.hp.current}/{token.hp.max}</span>
						{/if}
						{#each token.conditions as condition (condition)}
							<span class="badge">{condition}</span>
						{/each}
						<button class="btn btn-sm btn-danger" aria-label="Remove {token.name}" onclick={() => removeTokenFromMap(token.id)}>Remove</button>
					</div>
				{/each}
			{/if}
		</div>
	{:else}
		<div class="empty">
			<div class="e-title">No map open</div>
			<p class="small" style="margin:0">Create a battle map above, then add tokens and fog.</p>
		</div>
	{/if}
{/if}

<style>
	.vtt-head {
		margin-top: 1rem;
		margin-bottom: 0.8rem;
	}
	.vtt-layout {
		display: grid;
		gap: 1rem;
	}
	.vtt-layout > * {
		min-width: 0;
	}
	@media (min-width: 900px) {
		.vtt-layout {
			grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
			align-items: start;
		}
	}
	.map-title {
		justify-content: space-between;
		align-items: flex-start;
		margin-bottom: 0.8rem;
	}
	.create-grid,
	.resize-row,
	.align-row,
	.draw-opts {
		display: grid;
		gap: 0.55rem;
		margin-bottom: 0.7rem;
	}
	.create-grid {
		grid-template-columns: 1fr;
	}
	@media (min-width: 700px) {
		.create-grid {
			grid-template-columns: minmax(0, 1.4fr) 5.5rem 5.5rem auto;
			align-items: end;
		}
		.resize-row,
		.align-row {
			grid-template-columns: 6.5rem 6.5rem auto;
			align-items: end;
		}
		.align-row {
			grid-template-columns: 7rem 6.5rem 6.5rem auto;
		}
	}
	.create-grid label,
	.resize-row label,
	.align-row label,
	.draw-opts label {
		margin: 0;
	}
	.draw-opts select {
		max-width: 14rem;
	}
	.map-list {
		margin-top: 0.8rem;
	}
	.map-row,
	.token-add-row,
	.token-row {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		flex-wrap: wrap;
		padding: 0.45rem 0;
		border-top: 1px solid var(--line);
		min-height: 44px;
	}
	.map-row:first-child,
	.token-add-row:first-child,
	.token-row:first-child {
		border-top: none;
	}
	.map-open,
	.token-select {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.map-open.on,
	.token-select.on,
	.view-toggle.on,
	.tool-wrap .btn.on {
		border-color: var(--gold-soft);
		background: var(--gold-faint);
		color: var(--gold);
	}
	.tool-wrap {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-bottom: 0.7rem;
	}
	.token-tabs {
		margin-bottom: 0.7rem;
	}
	.view-row {
		margin-bottom: 0.6rem;
	}
	.map-bg-row {
		margin-bottom: 0.1rem;
	}
	.bg-note {
		margin: 0.15rem 0 0.7rem;
	}
	.table-help {
		margin-top: 0.8rem;
	}
	.status {
		color: var(--moss);
		font-weight: 600;
	}
	.selected-token {
		border-top: 1px solid var(--line);
		padding-top: 0.7rem;
		margin-top: 0.8rem;
	}
	.token-sect {
		margin-top: 0.85rem;
	}
	.move-controls {
		margin: 0.5rem 0;
	}
	.hp-editor {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: flex-end;
	}
	.hp-editor label {
		flex: 1 1 5.5rem;
		margin: 0;
		min-width: 0;
	}
	.hp-editor .input {
		margin-top: 0.25rem;
	}
	.cond-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0.1rem 0 0.65rem;
	}
	.cond-chip {
		min-height: 44px;
		padding: 0 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		background: var(--panel-2);
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 600;
	}
	.cond-chip:hover {
		border-color: var(--gold-soft);
		color: var(--text);
	}
	.cond-chip.on {
		border-color: var(--gold-soft);
		background: var(--gold-faint);
		color: var(--gold);
	}
	.token-actions {
		border-top: 1px solid var(--line);
		margin-top: 0.8rem;
		padding-top: 0.7rem;
	}
	.token-results {
		margin-top: 0.5rem;
	}
	.manual-row {
		margin-top: 0.4rem;
	}
	.map-panel,
	.token-panel,
	.map-picker,
	.token-list {
		min-width: 0;
		max-width: 100%;
	}
	.map-settings {
		margin-top: 0.9rem;
		border-top: 1px solid var(--line);
		padding-top: 0.6rem;
	}
	@media (max-width: 699px) {
		.create-grid {
			grid-template-columns: 1fr 1fr;
		}
		.create-grid > input,
		.create-grid > button {
			grid-column: 1 / -1;
		}
	}
</style>
