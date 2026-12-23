// One small search helper for the compendium and the monster pickers, so
// name/meta filtering and prefix-first ranking live in one tested place.

export interface SearchOptions<T> {
	/** Primary text, usually the name. Exact/prefix/substring all match. */
	name: (item: T) => string;
	/** Optional secondary text, matched only when the name does not match. */
	extra?: (item: T) => string;
	/** Cap the result list, e.g. the 12 monster rows the pickers show. */
	limit?: number;
}

export function searchItems<T>(items: T[], query: string, options: SearchOptions<T>): T[] {
	const q = query.trim().toLowerCase();
	const cap = (list: T[]): T[] => (options.limit === undefined ? list : list.slice(0, options.limit));
	if (!q) return cap(items);

	const scored: { item: T; score: number }[] = [];
	for (const item of items) {
		const name = options.name(item).toLowerCase();
		let score = 0;
		if (name === q) score = 100;
		else if (name.startsWith(q)) score = 80;
		else if (name.includes(q)) score = 60;
		else if (options.extra?.(item).toLowerCase().includes(q)) score = 30;
		if (score > 0) scored.push({ item, score });
	}

	scored.sort(
		(a, b) => b.score - a.score || options.name(a.item).localeCompare(options.name(b.item))
	);
	return cap(scored.map((entry) => entry.item));
}
