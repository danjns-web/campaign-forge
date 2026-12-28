// Shared provenance rules for data-src/: only System Reference Document 5.1
// records are allowed.
//
// Open5e's `?document__slug=wotc-srd` query filters top-level records only.
// Nested records (class `archetypes`, race `subraces`) come back from every
// publisher, each with its own document__slug / document__title, so they have
// to be checked separately.

export const SRD_SLUG = 'wotc-srd';
export const SRD_TITLE = '5e Core Rules';

/** Nested arrays whose entries are Open5e records and must state a source. */
const RECORD_ARRAYS = new Set(['archetypes', 'subraces']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasSource = (value) => 'document__slug' in value || 'document__title' in value;
const isSrd = (value) =>
	value.document__slug === SRD_SLUG && value.document__title === SRD_TITLE;

/** True when `value` is a record that is not provably from the SRD. */
function isForeign(value, mustHaveSource) {
	return isObject(value) && (mustHaveSource || hasSource(value)) && !isSrd(value);
}

function walk(value, path, mustHaveSource, onForeign) {
	if (Array.isArray(value)) {
		return value.flatMap((item, i) => {
			const itemPath = `${path}[${i}]`;
			if (isForeign(item, mustHaveSource)) {
				onForeign(itemPath, item);
				return [];
			}
			return [walk(item, itemPath, false, onForeign)];
		});
	}
	if (!isObject(value)) return value;
	const out = {};
	for (const [key, child] of Object.entries(value)) {
		const childPath = `${path}.${key}`;
		if (isForeign(child, false)) {
			onForeign(childPath, child);
			continue;
		}
		out[key] = walk(child, childPath, RECORD_ARRAYS.has(key), onForeign);
	}
	return out;
}

/**
 * Split a category's `results` into SRD-only records (nested ones included)
 * and a list of everything that was removed.
 */
export function filterSrd(results) {
	const removed = [];
	const kept = walk(results, 'results', true, (path, record) => {
		removed.push({
			path,
			name: record.name ?? record.slug ?? '(unnamed)',
			source: record.document__title ?? record.document__slug ?? '(no source)'
		});
	});
	return { kept, removed };
}
