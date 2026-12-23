<script lang="ts">
	// Tiny inline SVG icon set. Stroke-based, inherits currentColor.
	// Every icon is one or more path "d" strings; zero-length segments
	// with round linecaps render as dots (used for the d6 pips).
	const paths: Record<string, string[]> = {
		d20: [
			'M12 2.5 L20.5 7.5 V16.5 L12 21.5 L3.5 16.5 V7.5 Z',
			'M12 6.5 L17.5 15.5 H6.5 Z',
			'M12 2.5 V6.5',
			'M6.5 15.5 L3.5 16.5',
			'M17.5 15.5 L20.5 16.5'
		],
		book: [
			'M4 19.5A2.5 2.5 0 0 1 6.5 17H20',
			'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'
		],
		shield: ['M12 3l7 3v5c0 4.6-3 7.6-7 9.2C8 18.6 5 15.6 5 11V6z'],
		dice: [
			'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
			'M8.5 8.5h.01',
			'M12 12h.01',
			'M15.5 15.5h.01'
		],
		banner: ['M6 21V3', 'M6 4h11.5l-2.7 4 2.7 4H6'],
		map: [
			'M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2z',
			'M9 3v16',
			'M15 5v16'
		],
		flask: ['M10 3h4', 'M10 3v5.2L4.8 17.5A2.4 2.4 0 0 0 6.9 21h10.2a2.4 2.4 0 0 0 2.1-3.5L14 8.2V3', 'M7.5 15h9'],
		notes: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M9 13h6', 'M9 17h4'],
		sword: [
			'M14.5 17.5 3 6V3h3l11.5 11.5z',
			'M13 19l6-6',
			'M16 16l4 4',
			'M19 21l2-2'
		],
		plus: ['M12 5v14', 'M5 12h14'],
		minus: ['M5 12h14'],
		trash: ['M4 7h16', 'M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2', 'M6.5 7l1 13h9l1-13', 'M10 11v5', 'M14 11v5'],
		pencil: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
		search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14', 'M16.5 16.5L21 21'],
		download: ['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14'],
		upload: ['M12 15V3', 'M7 8l5-5 5 5', 'M5 21h14'],
		back: ['M19 12H5', 'M12 19l-7-7 7-7'],
		x: ['M6 6l12 12', 'M18 6L6 18'],
		check: ['M4 12.5l5 5L20 6.5'],
		heart: [
			'M12 20.5s-7.5-4.8-9.5-9.3A5.2 5.2 0 0 1 12 6.3a5.2 5.2 0 0 1 9.5 4.9c-2 4.5-9.5 9.3-9.5 9.3z'
		],
		moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
		star: [
			'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z'
		],
		home: ['M4 10.5 12 3.5l8 7', 'M6 9.5V20h12V9.5', 'M10 20v-6h4v6']
	};

	let { name, size = 20 }: { name: string; size?: number } = $props();
	const d = $derived(paths[name] ?? []);
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#each d as p (p)}
		<path d={p} />
	{/each}
</svg>