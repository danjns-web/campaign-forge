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
		MAX_MAP_BACKGROUND_CHARS,
		SRD_CONDITIONS,
		addToken,
		emptyMapHistory,
		isFogged,
		moveToken,
		recordMapChange,
		redoMap,
		removeToken,
		revealAll,
		setFog,
		setTokenConditions,
		setTokenHp,
		toggleFog,
		toggleTokenCondition,
		undoMap,
		type BattleMap,
		type MapHistory,
		type SrdCondition,
		type TokenDraft
	} from '#lib/core/vtt.ts';
	import BattleMapView from '#lib/components/BattleMapView.svelte';
	import Icon from '#lib/components/Icon.svelte';

	const MAX_BACKGROUND_EDGE = 1200;
	const ALLOWED_BACKGROUND_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

	let selectedMapId = $state<string | null>(null);
	let campaignId = $state<string | null>(null);
	let newMapName = $state('');
	let tool = $state<'move' | 'fog' | 'reveal'>('move');
	let playerView = $state(false);
	let selectedTokenId = $state<string | null>(null);
	let status = $state('');
	let monsters = $state<GenericEntry[]>([]);
	let monsterQuery = $state('');
	let addTab = $state<'party' | 'monsters' | 'homebrew' | 'manual'>('party');
	let manualName = $state('');
	let loadError = $state('');

	// In-memory undo/redo snapshots per map. Reloading starts a fresh stack.
	let historyByMap = $state<Record<string, MapHistory>>({});
	let hpCurrent = $state<string | number | null>('');
	let hpMax = $state<string | number | null>('');
	let hpTokenKey = '';
	let backgroundError = $state('');
	let backgroundBusy = $state(false);
	let backgroundInput = $state<HTMLInputElement | undefined>(undefined);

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

	// Keep the map picker valid when the campaign filter or saved maps change.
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
	});
	// Load the HP inputs when the selected token or its saved HP changes.
	$effect(() => {
		const token = selectedToken;
		const key = token ? `${token.id}:${token.hp?.current ?? ''}:${token.hp?.max ?? ''}` : '';
		if (key === hpTokenKey) return;
		hpTokenKey = key;
		hpCurrent = token?.hp ? String(token.hp.current) : '';
		hpMax = token?.hp ? String(token.hp.max) : '';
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

	/** Apply one map edit and record the previous map for undo. */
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

	function createNewMap() {
		if (campaignMissing) return;
		const map = createMap(newMapName || 'Battle map', campaignId);
		newMapName = '';
		selectedMapId = map.id;
		selectedTokenId = null;
		backgroundError = '';
		status = `Created ${map.name}.`;
	}

	function selectMap(id: string) {
		selectedMapId = id;
		selectedTokenId = null;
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

	function setTool(next: 'move' | 'fog' | 'reveal') {
		if (playerView) return;
		tool = next;
		status = '';
	}

	function togglePlayerView() {
		playerView = !playerView;
		status = playerView
			? 'Player view hides fogged squares and tokens on them.'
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

		const clicked = map.tokens.find((token) => token.x === x && token.y === y);
		if (clicked) {
			selectedTokenId = clicked.id;
			status = `Selected ${clicked.name}. Click an empty square to move it.`;
			return;
		}
		if (!selectedToken) {
			status = 'Select a token first, then click an empty square.';
			return;
		}
		const next = applyMapChange((current) => moveToken(current, selectedToken.id, x, y));
		const moved = next?.tokens.find((token) => token.id === selectedToken.id);
		status = moved?.x === x && moved.y === y
			? `Moved ${moved.name} to square ${x + 1}, ${y + 1}.`
			: 'That square is occupied, or the token is no longer on this map.';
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
		status = moved && (moved.x !== token.x || moved.y !== token.y)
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

	// Number inputs bind as numbers (or null) in Svelte 5, so parse defensively.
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

	async function prepareBackground(file: File): Promise<string> {
		const bitmap = await createImageBitmap(file);
		try {
			const scale = Math.min(1, MAX_BACKGROUND_EDGE / Math.max(bitmap.width, bitmap.height));
			const width = Math.max(1, Math.round(bitmap.width * scale));
			const height = Math.max(1, Math.round(bitmap.height * scale));
			const canvas = document.createElement('canvas');
			canvas.width = width;
			canvas.height = height;
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('This browser could not prepare that image.');
			ctx.drawImage(bitmap, 0, 0, width, height);

			let mime = 'image/webp';
			let quality = 0.78;
			let url = canvas.toDataURL(mime, quality);
			if (!url.startsWith('data:image/webp')) {
				mime = 'image/jpeg';
				quality = 0.78;
				url = canvas.toDataURL(mime, quality);
			}
			while (url.length > MAX_MAP_BACKGROUND_CHARS && quality > 0.32) {
				quality = Math.round((quality - 0.08) * 100) / 100;
				url = canvas.toDataURL(mime, quality);
			}
			if (url.length > MAX_MAP_BACKGROUND_CHARS) {
				throw new Error('That image is still too large after resizing. Try a smaller or simpler image.');
			}
			return url;
		} finally {
			bitmap.close();
		}
	}

	async function onBackgroundFile(files: FileList | null) {
		const file = files?.[0];
		if (!file) return;
		backgroundError = '';
		if (!ALLOWED_BACKGROUND_TYPES.has(file.type)) {
			backgroundError = 'Choose a PNG, JPEG or WebP image.';
			if (backgroundInput) backgroundInput.value = '';
			return;
		}
		if (file.size > 12 * 1024 * 1024) {
			backgroundError = 'That image is over 12 MB. Choose a smaller file.';
			if (backgroundInput) backgroundInput.value = '';
			return;
		}
		backgroundBusy = true;
		try {
			const dataUrl = await prepareBackground(file);
			const map = selectedMap;
			if (!map) return;
			applyMapChange((current) => ({ ...current, background: dataUrl }));
			if (getVttStorageError()) {
				backgroundError = getVttStorageError() ?? 'Could not save that image.';
			} else {
				status = 'Map background set. The image is stored only in this browser.';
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
		applyMapChange((current) => ({ ...current, background: null }));
		backgroundError = '';
		status = 'Map background removed.';
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<svelte:head>
	<title>{selectedMap?.name ?? 'Battle table'} - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Battle table</h1>
		<p class="sub">An original 8×8 grid for maps, tokens and fog. Saved on this device.</p>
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
		<div class="row">
			<input
				class="input"
				type="text"
				placeholder="New map name, e.g. The old mill"
				aria-label="New battle map name"
				bind:value={newMapName}
			/>
			<button class="btn btn-primary" onclick={createNewMap} disabled={campaignMissing}>
				<Icon name="plus" size={16} /> Create map
			</button>
		</div>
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
						<span class="muted small num">{map.tokens.length} tokens · {map.fog.length} fogged</span>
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
						<p class="muted small">{selectedMap.tokens.length} tokens · {selectedMap.fog.length} fogged squares</p>
					</div>
					<button
						class="btn btn-sm btn-danger"
						aria-label={`Delete ${selectedMap.name}`}
						onclick={deleteSelectedMap}
					>
						<Icon name="trash" size={15} /> Delete map
					</button>
				</div>

				<div class="seg tool-seg" role="group" aria-label="Map tools">
					<button
						class:on={tool === 'move'}
						aria-pressed={tool === 'move'}
						disabled={playerView}
						onclick={() => setTool('move')}>Move token</button
					>
					<button
						class:on={tool === 'fog'}
						aria-pressed={tool === 'fog'}
						disabled={playerView}
						onclick={() => setTool('fog')}>Fog</button
					>
					<button
						class:on={tool === 'reveal'}
						aria-pressed={tool === 'reveal'}
						disabled={playerView}
						onclick={() => setTool('reveal')}>Reveal</button
					>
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
					<button class="btn btn-sm" disabled={playerView || !canUndo} onclick={undoLastChange}>
						Undo
					</button>
					<button class="btn btn-sm" disabled={playerView || !canRedo} onclick={redoLastChange}>
						Redo
					</button>
				</div>

				<div class="row map-bg-row">
					<button
						class="btn btn-sm"
						disabled={playerView || backgroundBusy}
						onclick={() => backgroundInput?.click()}
					>
						<Icon name="upload" size={15} />
						{backgroundBusy ? 'Preparing image…' : selectedMap.background ? 'Change background' : 'Set background'}
					</button>
					{#if selectedMap.background}
						<button class="btn btn-sm btn-ghost" disabled={playerView} onclick={removeBackground}>
							Remove background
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
				{#if backgroundError}
					<p class="error small" role="alert">{backgroundError}</p>
				{/if}
				<p class="small faint bg-note">
					Optional background images stay in this browser, resized to fit. Use art you own or
					have permission to use.
				</p>

				<BattleMapView
					map={selectedMap}
					{tool}
					{playerView}
					selectedTokenId={selectedTokenId}
					onCell={onCell}
					onMoveToken={moveTokenById}
					onDeleteToken={removeTokenFromMap}
				/>
				<p class="small muted table-help">
					{#if playerView}
						Player view hides fogged squares and tokens on them. Switch to DM view to edit.
					{:else}
						Choose a tool, then click a square. In Move mode, select a token and click an empty
						square, use the arrow buttons, or focus a square and use the arrow keys. Delete or
						Backspace removes the focused token; Ctrl/Cmd+Z undoes changes.
					{/if}
				</p>
				{#if getVttStorageError()}
					<p class="error small" role="alert">{getVttStorageError()}</p>
				{/if}
				{#if status}
					<p class="status" aria-live="polite">{status}</p>
				{/if}

				{#if selectedToken}
					<div class="selected-token">
						<div class="sect">Selected token</div>
						<strong>{selectedToken.name}</strong>
						<p class="muted small num">Square {selectedToken.x + 1}, {selectedToken.y + 1} · {selectedToken.source}</p>
						<div class="row move-controls">
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} up" onclick={() => moveSelected(0, -1)}>↑</button>
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} left" onclick={() => moveSelected(-1, 0)}>←</button>
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} right" onclick={() => moveSelected(1, 0)}>→</button>
							<button class="btn btn-sm btn-icon" aria-label="Move {selectedToken.name} down" onclick={() => moveSelected(0, 1)}>↓</button>
						</div>

						<div class="sect token-sect">Token HP</div>
						<div class="hp-editor">
							<label>
								Current
								<input
									class="input"
									type="number"
									min="0"
									bind:value={hpCurrent}
									aria-label="Current HP for {selectedToken.name}"
								/>
							</label>
							<label>
								Max
								<input
									class="input"
									type="number"
									min="1"
									bind:value={hpMax}
									aria-label="Max HP for {selectedToken.name}"
								/>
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
							<button
								class="btn btn-sm btn-danger"
								onclick={() => removeTokenFromMap(selectedToken.id)}
							>Remove token</button
							>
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
						<span class="muted small num">square {token.x + 1}, {token.y + 1}</span>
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
	.view-toggle.on {
		border-color: var(--gold-soft);
		background: var(--gold-faint);
		color: var(--gold);
	}
	.tool-seg,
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
	@media (max-width: 639px) {
		.hp-editor label {
			flex-basis: 6.5rem;
		}
	}
</style>
