// Builds static/data-bundle.json from data-src/*.json:
// - strips fields the app never uses (url, and document__* at every depth)
// - keeps SRD class tables for spell slots and Warlock pact magic
// - keeps class archetypes: data-src/ holds SRD 5.1 subclasses only, enforced
//   by scripts/check-srd.mjs
// - packs all categories into one JSON document
// - gzips + base64-encodes it so the whole SRD ships as a single small file
// Run via the predev/prebuild npm hooks; the app loader decompresses it with
// the native DecompressionStream API.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const SRC_DIR = path.join(ROOT, 'data-src');
const OUT_FILE = path.join(ROOT, 'static', 'data-bundle.json');

/** Remove Open5e source metadata from a value and everything nested in it. */
function stripSource(value) {
	if (Array.isArray(value)) return value.map(stripSource);
	if (value === null || typeof value !== 'object') return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([k]) => !k.startsWith('document__'))
			.map(([k, v]) => [k, stripSource(v)])
	);
}

/** Drop metadata, links and unused tables from a top-level record. Class
 *  tables are kept for character sheets. */
function slim(record, keepTable = false) {
	const out = stripSource(record);
	delete out.url;
	// Spell records carry subclass labels (archetype, circles) that name
	// subclasses outside the SRD 5.1. The app never reads them.
	delete out.archetype;
	delete out.circles;
	if (!keepTable) delete out.table;
	return out;
}

const files = await readdir(SRC_DIR);
const bundle = { version: 1, generatedAt: new Date().toISOString(), files: {} };

for (const name of files.sort()) {
	if (!name.endsWith('.json')) continue;
	const category = path.basename(name, '.json');
	const raw = JSON.parse(await readFile(path.join(SRC_DIR, name), 'utf8'));
	const results = (raw.results ?? []).map((record) => slim(record, category === 'classes'));
	bundle.files[category] = { meta: raw.meta ?? null, count: results.length, results };
	console.log(`${category}: ${results.length} entries`);
}

const json = JSON.stringify(bundle);
const gz = gzipSync(Buffer.from(json, 'utf8'), { level: 9 });
const payload = {
	gzipBase64: gz.toString('base64'),
	plainBytes: json.length,
	gzipBytes: gz.length
};
await writeFile(OUT_FILE, JSON.stringify(payload));
console.log(`\nwrote ${path.relative(ROOT, OUT_FILE)}: ${json.length} -> ${gz.length} bytes gzipped (${(payload.plainBytes / 1024 / 1024).toFixed(2)} MB -> ${(payload.gzipBytes / 1024).toFixed(0)} KB)`);