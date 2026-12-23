// Builds static/data-bundle.json from data-src/*.json:
// - strips fields the app never uses (document__*, url, archetypes)
// - keeps SRD class tables for spell slots and Warlock pact magic
// - packs all categories into one JSON document
// - gzips + base64-encodes it so the whole SRD ships as a single small file
//   (OpenBot static hosting caps sites at 2 MB / 20 files)
// Run via the predev/prebuild npm hooks; the app loader decompresses it with
// the native DecompressionStream API.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const SRC_DIR = path.join(ROOT, 'data-src');
const OUT_FILE = path.join(ROOT, 'static', 'data-bundle.json');

/** Fields removed from every record: repo metadata, links, and unused heavy
 *  structures. Class tables are retained separately for character sheets. */
const DROP_FIELDS = new Set(['document__slug', 'document__title', 'document__license_url', 'document__url', 'url', 'archetypes']);

function slim(record, keepTable = false) {
	const out = {};
	for (const [k, v] of Object.entries(record)) {
		if (DROP_FIELDS.has(k) || (k === 'table' && !keepTable)) continue;
		out[k] = v;
	}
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