<script lang="ts">
	import {
		DEFAULT_CELL_PX,
		drawingAt,
		isFogged,
		rulerFeet,
		tokenAt,
		tokenDrawSquares,
		tokenFootprint,
		tokenHiddenFromPlayers,
		tokenStatusLabel,
		visibleDrawings,
		visibleTokens,
		type BattleMap,
		type Cell,
		type MapDrawing,
		type Point,
		type VttToken
	} from '#lib/core/vtt.ts';

	export type MapTool =
		| 'move'
		| 'fog'
		| 'fogBrush'
		| 'fogRect'
		| 'reveal'
		| 'ruler'
		| 'draw'
		| 'rect'
		| 'circle'
		| 'text'
		| 'erase';

	let {
		map,
		tool,
		playerView,
		selectedTokenId,
		selectedDrawingId,
		drawingColour,
		hideNewDrawings,
		onCell,
		onMoveToken,
		onDropToken,
		onDeleteToken,
		onPaintFog,
		onFogRect,
		onAddDrawing,
		onEraseAt,
		onSelectDrawing
	}: {
		map: BattleMap;
		tool: MapTool;
		playerView: boolean;
		selectedTokenId: string | null;
		selectedDrawingId: string | null;
		drawingColour: string;
		hideNewDrawings: boolean;
		onCell: (x: number, y: number) => void;
		onMoveToken: (id: string, dx: number, dy: number) => void;
		onDropToken: (id: string, x: number, y: number) => void;
		onDeleteToken: (id: string) => void;
		onPaintFog: (cells: Cell[], hidden: boolean) => void;
		onFogRect: (x0: number, y0: number, x1: number, y1: number, hidden: boolean) => void;
		onAddDrawing: (drawing: MapDrawing) => void;
		onEraseAt: (x: number, y: number) => void;
		onSelectDrawing: (id: string | null) => void;
	} = $props();

	const CELL = DEFAULT_CELL_PX;

	let viewportEl = $state<HTMLDivElement | undefined>(undefined);
	let panX = $state(24);
	let panY = $state(24);
	let zoom = $state(1);
	let fittedFor = $state('');
	let userMovedView = $state(false);
	let bgNatural = $state({ width: 0, height: 0 });

	let dragMode = $state<'none' | 'pan' | 'token' | 'tool'>('none');
	let dragTokenId = $state<string | null>(null);
	let dragMoved = $state(false);
	let pointerStart = { x: 0, y: 0, panX: 0, panY: 0 };
	let pinchStart: { dist: number; zoom: number; panX: number; panY: number; cx: number; cy: number } | null =
		null;
	let pointers = new Map<number, { x: number; y: number }>();

	let previewCells = $state<Cell[]>([]);
	let previewFogHidden = $state(true);
	let draftPoints = $state<Point[]>([]);
	let draftStart = $state<Point | null>(null);
	let draftEnd = $state<Point | null>(null);
	let ghostToken = $state<{ id: string; x: number; y: number } | null>(null);
	let rulerLive = $state<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

	const worldW = $derived(map.width * CELL);
	const worldH = $derived(map.height * CELL);
	const shownTokens = $derived(visibleTokens(map, playerView));
	const shownDrawings = $derived(visibleDrawings(map, playerView));
	const cells = $derived.by((): Cell[] => {
		const out: Cell[] = [];
		for (let y = 0; y < map.height; y++) {
			for (let x = 0; x < map.width; x++) out.push({ x, y });
		}
		return out;
	});

	const bgStyle = $derived.by(() => {
		if (!map.background) return '';
		const naturalW = bgNatural.width || map.width * CELL;
		const square = map.bgSquareSize > 0 ? map.bgSquareSize : naturalW / map.width;
		const scale = CELL / square;
		const width = naturalW * scale;
		const height = (bgNatural.height || map.height * CELL) * scale;
		const left = map.bgOffsetX * CELL;
		const top = map.bgOffsetY * CELL;
		return `left:${left}px;top:${top}px;width:${width}px;height:${height}px;`;
	});

	$effect(() => {
		const key = `${map.id}:${map.width}x${map.height}`;
		if (!viewportEl || fittedFor === key) return;
		fittedFor = key;
		userMovedView = false;
		queueMicrotask(() => fitMap());
	});

	$effect(() => {
		const el = viewportEl;
		if (!el) return;
		const observer = new ResizeObserver(() => {
			if (!userMovedView) fitMap();
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	$effect(() => {
		const src = map.background;
		if (!src) {
			bgNatural = { width: 0, height: 0 };
			return;
		}
		const image = new Image();
		image.onload = () => {
			bgNatural = { width: image.naturalWidth, height: image.naturalHeight };
		};
		image.src = src;
	});

	function clampZoom(value: number): number {
		return Math.max(0.2, Math.min(3.5, value));
	}

	export function fitMap() {
		if (!viewportEl) return;
		const vw = viewportEl.clientWidth;
		const vh = viewportEl.clientHeight;
		if (vw < 8 || vh < 8) return;
		const next = clampZoom(Math.min(vw / worldW, vh / worldH) * 0.94);
		zoom = next;
		panX = (vw - worldW * next) / 2;
		panY = (vh - worldH * next) / 2;
	}

	export function zoomBy(factor: number) {
		if (!viewportEl) return;
		userMovedView = true;
		const vw = viewportEl.clientWidth;
		const vh = viewportEl.clientHeight;
		zoomAt(vw / 2, vh / 2, clampZoom(zoom * factor));
	}

	function zoomAt(cx: number, cy: number, nextZoom: number) {
		userMovedView = true;
		const worldX = (cx - panX) / zoom;
		const worldY = (cy - panY) / zoom;
		zoom = nextZoom;
		panX = cx - worldX * zoom;
		panY = cy - worldY * zoom;
	}

	function viewportPoint(event: { clientX: number; clientY: number }): Point {
		const rect = viewportEl?.getBoundingClientRect();
		if (!rect) return { x: 0, y: 0 };
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function worldPoint(event: { clientX: number; clientY: number }): Point {
		const view = viewportPoint(event);
		return { x: (view.x - panX) / zoom, y: (view.y - panY) / zoom };
	}

	function gridPoint(event: { clientX: number; clientY: number }): Point {
		const world = worldPoint(event);
		return { x: world.x / CELL, y: world.y / CELL };
	}

	function cellFromEvent(event: { clientX: number; clientY: number }): Cell | null {
		const grid = gridPoint(event);
		const x = Math.floor(grid.x);
		const y = Math.floor(grid.y);
		if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
		return { x, y };
	}

	function snapOrigin(token: VttToken, grid: Point): Cell {
		const span = tokenFootprint(token.size);
		const x = Math.max(0, Math.min(map.width - span, Math.round(grid.x - span / 2)));
		const y = Math.max(0, Math.min(map.height - span, Math.round(grid.y - span / 2)));
		return { x, y };
	}

	function onWheel(event: WheelEvent) {
		event.preventDefault();
		userMovedView = true;
		const view = viewportPoint(event);
		const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
		zoomAt(view.x, view.y, clampZoom(zoom * factor));
	}

	function pinchDistance(): number {
		const pts = [...pointers.values()];
		if (pts.length < 2) return 0;
		return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
	}

	function pinchCentre(): Point {
		const pts = [...pointers.values()];
		return { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
	}

	function beginPinch() {
		userMovedView = true;
		const centre = pinchCentre();
		pinchStart = { dist: pinchDistance(), zoom, panX, panY, cx: centre.x, cy: centre.y };
		dragMode = 'none';
		dragTokenId = null;
		ghostToken = null;
	}

	function onPointerDown(event: PointerEvent) {
		if (!viewportEl) return;
		viewportEl.setPointerCapture(event.pointerId);
		const view = viewportPoint(event);
		pointers.set(event.pointerId, view);
		if (pointers.size === 2) {
			beginPinch();
			return;
		}
		if (event.button !== 0 && event.pointerType === 'mouse') return;

		dragMoved = false;
		pointerStart = { x: view.x, y: view.y, panX, panY };
		const cell = cellFromEvent(event);
		const grid = gridPoint(event);
		const hitToken = cell ? tokenAt(map, cell.x, cell.y) : undefined;

		if (playerView) {
			dragMode = 'pan';
			return;
		}

		if (tool === 'move' && hitToken) {
			dragMode = 'token';
			dragTokenId = hitToken.id;
			return;
		}

		if (tool === 'move' || event.shiftKey || event.button === 1) {
			dragMode = 'pan';
			return;
		}

		dragMode = 'tool';
		if (tool === 'fog' || tool === 'fogBrush' || tool === 'reveal') {
			previewFogHidden = tool !== 'reveal';
			previewCells = cell ? [cell] : [];
		} else if (tool === 'fogRect') {
			previewFogHidden = true;
			previewCells = cell ? [cell] : [];
			draftStart = cell ? { x: cell.x, y: cell.y } : grid;
			draftEnd = draftStart;
		} else if (tool === 'draw') {
			draftPoints = [grid];
		} else if (tool === 'rect' || tool === 'circle' || tool === 'ruler') {
			draftStart = grid;
			draftEnd = grid;
			if (tool === 'ruler') rulerLive = { x1: grid.x, y1: grid.y, x2: grid.x, y2: grid.y };
		} else if (tool === 'erase') {
			onEraseAt(grid.x, grid.y);
		} else if (tool === 'text') {
			dragMode = 'pan';
		}
	}

	function onPointerMove(event: PointerEvent) {
		if (!pointers.has(event.pointerId) && dragMode === 'none' && !pinchStart) return;
		const view = viewportPoint(event);
		if (pointers.has(event.pointerId)) pointers.set(event.pointerId, view);

		if (pinchStart && pointers.size >= 2) {
			const dist = pinchDistance();
			if (pinchStart.dist > 0) {
				const centre = pinchCentre();
				const next = clampZoom(pinchStart.zoom * (dist / pinchStart.dist));
				const worldX = (pinchStart.cx - pinchStart.panX) / pinchStart.zoom;
				const worldY = (pinchStart.cy - pinchStart.panY) / pinchStart.zoom;
				zoom = next;
				panX = centre.x - worldX * zoom;
				panY = centre.y - worldY * zoom;
			}
			return;
		}

		if (dragMode === 'none') return;
		const dx = view.x - pointerStart.x;
		const dy = view.y - pointerStart.y;
		if (Math.hypot(dx, dy) > 5) dragMoved = true;

		if (dragMode === 'pan') {
			userMovedView = true;
			panX = pointerStart.panX + dx;
			panY = pointerStart.panY + dy;
			return;
		}

		if (dragMode === 'token' && dragTokenId) {
			const token = map.tokens.find((item) => item.id === dragTokenId);
			if (!token) return;
			ghostToken = { id: token.id, ...snapOrigin(token, gridPoint(event)) };
			return;
		}

		if (dragMode !== 'tool') return;
		const cell = cellFromEvent(event);
		const grid = gridPoint(event);
		if (tool === 'fogBrush' || tool === 'reveal' || tool === 'fog') {
			if (cell && !previewCells.some((item) => item.x === cell.x && item.y === cell.y)) {
				previewCells = [...previewCells, cell];
			}
		} else if (tool === 'fogRect' && draftStart) {
			draftEnd = cell ? { x: cell.x, y: cell.y } : grid;
			const x0 = Math.round(draftStart.x);
			const y0 = Math.round(draftStart.y);
			const x1 = Math.round(draftEnd.x);
			const y1 = Math.round(draftEnd.y);
			const next: Cell[] = [];
			for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
				for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) next.push({ x, y });
			}
			previewCells = next;
		} else if (tool === 'draw') {
			draftPoints = [...draftPoints, grid];
		} else if ((tool === 'rect' || tool === 'circle' || tool === 'ruler') && draftStart) {
			draftEnd = grid;
			if (tool === 'ruler') rulerLive = { x1: draftStart.x, y1: draftStart.y, x2: grid.x, y2: grid.y };
		} else if (tool === 'erase') {
			onEraseAt(grid.x, grid.y);
		}
	}

	function finishTool() {
		if (tool === 'fog' && !dragMoved && previewCells[0]) {
			onCell(previewCells[0].x, previewCells[0].y);
		} else if ((tool === 'fogBrush' || tool === 'reveal' || (tool === 'fog' && dragMoved)) && previewCells.length) {
			onPaintFog(previewCells, tool !== 'reveal');
		} else if (tool === 'fogRect' && draftStart && draftEnd) {
			onFogRect(
				Math.round(draftStart.x),
				Math.round(draftStart.y),
				Math.round(draftEnd.x),
				Math.round(draftEnd.y),
				true
			);
		} else if (tool === 'draw' && draftPoints.length >= 2) {
			onAddDrawing({
				id: crypto.randomUUID(),
				kind: 'freehand',
				color: drawingColour,
				hidden: hideNewDrawings,
				width: 0.12,
				points: draftPoints
			});
		} else if (tool === 'rect' && draftStart && draftEnd) {
			onAddDrawing({
				id: crypto.randomUUID(),
				kind: 'rect',
				color: drawingColour,
				hidden: hideNewDrawings,
				x: draftStart.x,
				y: draftStart.y,
				w: draftEnd.x - draftStart.x,
				h: draftEnd.y - draftStart.y
			});
		} else if (tool === 'circle' && draftStart && draftEnd) {
			const r = Math.hypot(draftEnd.x - draftStart.x, draftEnd.y - draftStart.y);
			if (r > 0.05) {
				onAddDrawing({
					id: crypto.randomUUID(),
					kind: 'circle',
					color: drawingColour,
					hidden: hideNewDrawings,
					cx: draftStart.x,
					cy: draftStart.y,
					r
				});
			}
		} else if (tool === 'ruler' && draftStart && draftEnd) {
			onAddDrawing({
				id: crypto.randomUUID(),
				kind: 'ruler',
				color: drawingColour,
				hidden: hideNewDrawings,
				x1: draftStart.x,
				y1: draftStart.y,
				x2: draftEnd.x,
				y2: draftEnd.y
			});
		}
		previewCells = [];
		draftPoints = [];
		draftStart = null;
		draftEnd = null;
		rulerLive = null;
	}

	function onPointerUp(event: PointerEvent) {
		pointers.delete(event.pointerId);
		if (pointers.size < 2) pinchStart = null;
		if (pointers.size > 0) return;

		if (dragMode === 'token' && dragTokenId) {
			const token = map.tokens.find((item) => item.id === dragTokenId);
			if (token && dragMoved && ghostToken) onDropToken(token.id, ghostToken.x, ghostToken.y);
			else if (token && !dragMoved) onCell(token.x, token.y);
			ghostToken = null;
			dragTokenId = null;
			dragMode = 'none';
			return;
		}

		if (dragMode === 'tool') {
			finishTool();
			dragMode = 'none';
			return;
		}

		if (dragMode === 'pan' && !dragMoved && !playerView) {
			const cell = cellFromEvent(event);
			if (cell) {
				if (tool === 'text') {
					const grid = gridPoint(event);
					const label = prompt('Label text');
					if (label?.trim()) {
						onAddDrawing({
							id: crypto.randomUUID(),
							kind: 'text',
							color: drawingColour,
							hidden: hideNewDrawings,
							x: grid.x,
							y: grid.y,
							text: label.trim()
						});
					}
				} else if (tool === 'move') {
					onCell(cell.x, cell.y);
				} else {
					const grid = gridPoint(event);
					const hit = drawingAt(map, grid.x, grid.y);
					onSelectDrawing(hit?.id ?? null);
				}
			}
		}

		dragMode = 'none';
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
		const id = token?.id ?? selectedTokenId;
		if (!id) return;
		event.preventDefault();
		onMoveToken(id, dx, dy);
	}

	function drawingPath(drawing: MapDrawing): string {
		if (drawing.kind !== 'freehand') return '';
		return drawing.points
			.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x * CELL} ${point.y * CELL}`)
			.join(' ');
	}

	function tokenStyle(token: VttToken): string {
		const ghost = ghostToken?.id === token.id ? ghostToken : null;
		const x = ghost?.x ?? token.x;
		const y = ghost?.y ?? token.y;
		const span = tokenFootprint(token.size);
		const draw = tokenDrawSquares(token.size);
		const inset = ((span - draw) / 2) * CELL;
		return `left:${x * CELL + inset}px;top:${y * CELL + inset}px;width:${draw * CELL}px;height:${draw * CELL}px;`;
	}

	function squareLabel(x: number, y: number, token: VttToken | undefined, fogged: boolean): string {
		const status = token ? tokenStatusLabel(token) : '';
		return `Square ${x + 1}, ${y + 1}${token ? `, ${token.name}` : ''}${status ? `, ${status}` : ''}${fogged ? ', fogged' : ''}`;
	}

	function previewHas(x: number, y: number): boolean {
		return previewCells.some((cell) => cell.x === x && cell.y === y);
	}
</script>

<div class="map-chrome">
	<div class="zoom-bar" role="group" aria-label="Map view">
		<button type="button" class="btn btn-sm" onclick={() => zoomBy(1.2)}>Zoom in</button>
		<button type="button" class="btn btn-sm" onclick={() => zoomBy(1 / 1.2)}>Zoom out</button>
		<button type="button" class="btn btn-sm" onclick={fitMap}>Fit map</button>
		<span class="muted small num">{Math.round(zoom * 100)}%</span>
	</div>
	<div
		class="map-viewport"
		bind:this={viewportEl}
		role="application"
		aria-label="{map.name} battle map"
		onwheel={onWheel}
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onpointerup={onPointerUp}
		onpointercancel={onPointerUp}
	>
		<div
			class="map-world"
			style="width:{worldW}px;height:{worldH}px;transform:translate({panX}px,{panY}px) scale({zoom});"
		>
			{#if map.background}
				<img
					class="map-bg"
					src={map.background}
					alt=""
					aria-hidden="true"
					draggable="false"
					style={bgStyle}
				/>
			{/if}

			<svg class="draw-layer" viewBox="0 0 {worldW} {worldH}" aria-hidden="true">
				{#each shownDrawings as drawing (drawing.id)}
					{#if drawing.kind === 'freehand'}
						<path
							d={drawingPath(drawing)}
							fill="none"
							stroke={drawing.color}
							stroke-width={drawing.width * CELL}
							stroke-linecap="round"
							stroke-linejoin="round"
							class:picked={selectedDrawingId === drawing.id}
							opacity={drawing.hidden ? 0.45 : 1}
						/>
					{:else if drawing.kind === 'rect'}
						<rect
							x={Math.min(drawing.x, drawing.x + drawing.w) * CELL}
							y={Math.min(drawing.y, drawing.y + drawing.h) * CELL}
							width={Math.abs(drawing.w) * CELL}
							height={Math.abs(drawing.h) * CELL}
							fill="none"
							stroke={drawing.color}
							stroke-width="3"
							opacity={drawing.hidden ? 0.45 : 1}
						/>
					{:else if drawing.kind === 'circle'}
						<circle
							cx={drawing.cx * CELL}
							cy={drawing.cy * CELL}
							r={drawing.r * CELL}
							fill="none"
							stroke={drawing.color}
							stroke-width="3"
							opacity={drawing.hidden ? 0.45 : 1}
						/>
					{:else if drawing.kind === 'text'}
						<text
							x={drawing.x * CELL}
							y={drawing.y * CELL}
							fill={drawing.color}
							font-size="16"
							opacity={drawing.hidden ? 0.45 : 1}>{drawing.text}</text
						>
					{:else}
						<line
							x1={drawing.x1 * CELL}
							y1={drawing.y1 * CELL}
							x2={drawing.x2 * CELL}
							y2={drawing.y2 * CELL}
							stroke={drawing.color}
							stroke-width="3"
						/>
						<text
							x={((drawing.x1 + drawing.x2) / 2) * CELL}
							y={((drawing.y1 + drawing.y2) / 2) * CELL - 8}
							fill={drawing.color}
							font-size="14"
							text-anchor="middle"
							>{rulerFeet(drawing.x1, drawing.y1, drawing.x2, drawing.y2)} ft</text
						>
					{/if}
				{/each}
				{#if draftPoints.length > 1}
					<path
						d={draftPoints
							.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x * CELL} ${point.y * CELL}`)
							.join(' ')}
						fill="none"
						stroke={drawingColour}
						stroke-width="4"
					/>
				{/if}
				{#if tool === 'rect' && draftStart && draftEnd}
					<rect
						x={Math.min(draftStart.x, draftEnd.x) * CELL}
						y={Math.min(draftStart.y, draftEnd.y) * CELL}
						width={Math.abs(draftEnd.x - draftStart.x) * CELL}
						height={Math.abs(draftEnd.y - draftStart.y) * CELL}
						fill="none"
						stroke={drawingColour}
						stroke-width="3"
					/>
				{/if}
				{#if tool === 'circle' && draftStart && draftEnd}
					<circle
						cx={draftStart.x * CELL}
						cy={draftStart.y * CELL}
						r={Math.hypot(draftEnd.x - draftStart.x, draftEnd.y - draftStart.y) * CELL}
						fill="none"
						stroke={drawingColour}
						stroke-width="3"
					/>
				{/if}
				{#if rulerLive}
					<line
						x1={rulerLive.x1 * CELL}
						y1={rulerLive.y1 * CELL}
						x2={rulerLive.x2 * CELL}
						y2={rulerLive.y2 * CELL}
						stroke={drawingColour}
						stroke-width="3"
					/>
					<text
						x={((rulerLive.x1 + rulerLive.x2) / 2) * CELL}
						y={((rulerLive.y1 + rulerLive.y2) / 2) * CELL - 8}
						fill={drawingColour}
						font-size="14"
						text-anchor="middle"
						>{rulerFeet(rulerLive.x1, rulerLive.y1, rulerLive.x2, rulerLive.y2)} ft</text
					>
				{/if}
			</svg>

			<div
				class="cell-layer"
				class:hide-grid={!map.gridVisible}
				style="grid-template-columns: repeat({map.width}, {CELL}px); grid-template-rows: repeat({map.height}, {CELL}px);"
			>
				{#each cells as cell (cell.x + ',' + cell.y)}
					{@const token = tokenAt(map, cell.x, cell.y)}
					{@const origin = token && token.x === cell.x && token.y === cell.y ? token : undefined}
					{@const fogged = isFogged(map, cell.x, cell.y)}
					{@const hideFog = playerView && fogged}
					<button
						type="button"
						class="map-cell"
						class:alt={(cell.x + cell.y) % 2 === 0}
						class:fogged
						class:player-fog={hideFog}
						class:preview={previewHas(cell.x, cell.y)}
						class:selected={origin?.id === selectedTokenId}
						class:has-bg={!!map.background}
						aria-label={squareLabel(cell.x, cell.y, origin, fogged)}
						disabled={playerView}
						tabindex={playerView ? -1 : 0}
						onkeydown={(event) => onCellKeydown(event, cell.x, cell.y, origin)}
					>
						{#if fogged && !playerView}
							<span class="fog-mark" aria-hidden="true">fog</span>
						{/if}
					</button>
				{/each}
			</div>

			{#each shownTokens as token (token.id)}
				{#if !playerView || !tokenHiddenFromPlayers(map, token)}
					<div
						class="map-token source-{token.source}"
						class:selected={token.id === selectedTokenId}
						style={tokenStyle(token)}
						aria-hidden="true"
					>
						{#if token.image}
							<img src={token.image} alt="" draggable="false" />
						{:else}
							<span>{token.name.trim().charAt(0).toUpperCase() || '?'}</span>
						{/if}
						{#if token.hp}
							<span class="map-hp num">{token.hp.current}/{token.hp.max}</span>
						{/if}
						{#if token.conditions.length}
							<span class="map-cond-dot"></span>
						{/if}
					</div>
				{/if}
			{/each}
		</div>
	</div>
</div>

<style>
	.map-chrome {
		width: 100%;
		min-width: 0;
		max-width: 100%;
	}
	.zoom-bar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		align-items: center;
		margin-bottom: 0.55rem;
	}
	.map-viewport {
		position: relative;
		width: 100%;
		height: min(62vh, 560px);
		min-height: 280px;
		overflow: hidden;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		background:
			radial-gradient(circle at 20% 0%, rgba(217, 166, 72, 0.08), transparent 40%),
			#100e14;
		touch-action: none;
		cursor: grab;
	}
	.map-viewport:active {
		cursor: grabbing;
	}
	.map-world {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: 0 0;
		background: #1a1520;
		box-shadow: 0 0 0 1px var(--line);
	}
	.map-bg {
		position: absolute;
		z-index: 0;
		pointer-events: none;
		user-select: none;
		max-width: none;
	}
	.draw-layer {
		position: absolute;
		inset: 0;
		z-index: 3;
		pointer-events: none;
		overflow: visible;
	}
	.cell-layer {
		position: absolute;
		inset: 0;
		z-index: 2;
		display: grid;
	}
	.map-cell {
		position: relative;
		min-width: 0;
		min-height: 0;
		padding: 0;
		border: 1px solid rgba(74, 64, 89, 0.85);
		border-radius: 0;
		background: rgba(38, 32, 49, 0.55);
		color: var(--text);
	}
	.cell-layer.hide-grid .map-cell {
		border-color: transparent;
		background: transparent;
	}
	.map-cell.alt {
		background: rgba(47, 40, 57, 0.55);
	}
	.map-cell.has-bg {
		background: rgba(19, 16, 23, 0.18);
	}
	.map-cell.has-bg.alt {
		background: rgba(19, 16, 23, 0.28);
	}
	.cell-layer.hide-grid .map-cell.has-bg,
	.cell-layer.hide-grid .map-cell.has-bg.alt {
		background: transparent;
	}
	.map-cell:focus-visible {
		outline: 3px solid var(--gold-bright);
		outline-offset: -3px;
		z-index: 4;
	}
	.map-cell.fogged {
		background: rgba(13, 11, 16, 0.72);
	}
	.map-cell.player-fog {
		background: #0d0b10;
		border-color: #2c2433;
	}
	.map-cell.preview {
		box-shadow: inset 0 0 0 2px var(--gold);
	}
	.map-cell.selected {
		box-shadow: inset 0 0 0 2px var(--gold);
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
	.map-token {
		position: absolute;
		z-index: 5;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-weight: 700;
		border: 2px solid var(--gold-soft);
		background: var(--gold-faint);
		color: var(--gold-bright);
		pointer-events: none;
		overflow: hidden;
	}
	.map-token img {
		width: 100%;
		height: 100%;
		object-fit: cover;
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
	.map-token.selected {
		box-shadow: 0 0 0 3px var(--gold);
	}
	.map-hp {
		position: absolute;
		left: 2px;
		right: 2px;
		bottom: 2px;
		font-size: 0.58rem;
		line-height: 1.1;
		text-align: center;
		color: var(--text);
		text-shadow: 0 1px 2px #000;
		pointer-events: none;
	}
	.map-cond-dot {
		position: absolute;
		top: 3px;
		right: 3px;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--gold-bright);
		box-shadow: 0 0 0 1px rgba(19, 16, 23, 0.8);
	}
	@media (max-width: 639px) {
		.map-viewport {
			height: min(58vh, 520px);
		}
	}
</style>
