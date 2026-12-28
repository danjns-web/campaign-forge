// Fetch SRD content from the Open5e API (document slug: wotc-srd) and write
// raw JSON files into data-src/. scripts/build-data.mjs turns those into the
// bundle the app loads.
//
// The API's document filter covers top-level records only, so nested records
// (archetypes, subraces) from other publishers are removed here before writing.
//
// Content provenance:
//   Open5e API (https://api.open5e.com), filtered to the "wotc-srd" document,
//   i.e. content from the D&D System Reference Document 5.1 by Wizards of the
//   Coast LLC, licensed CC-BY-4.0 (irrevocable).
//   Attribution (required, verbatim, from the SRD 5.1 legal information):
//   "This work includes material taken from the System Reference Document 5.1
//   ("SRD 5.1") by Wizards of the Coast LLC and available at
//   https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1
//   is licensed under the Creative Commons Attribution 4.0 International
//   License available at
//   https://creativecommons.org/licenses/by/4.0/legalcode."
//
// Usage: node scripts/fetch-srd.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filterSrd, SRD_SLUG } from './srd-filter.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'data-src');

const CATEGORIES = [
  'monsters',
  'spells',
  'classes',
  'races',
  'backgrounds',
  'feats',
  'weapons',
  'armor',
  'magicitems',
  'conditions'
];

const API = 'https://api.open5e.com/v1';
const PAGE_SIZE = 100;

async function getJson(url) {
	const ac = new AbortController();
	const timer = setTimeout(() => ac.abort(), 30_000);
	try {
		const res = await fetch(url, { signal: ac.signal });
		if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
		return await res.json();
	} finally {
		clearTimeout(timer);
	}
}

async function fetchCategory(category) {
	const results = [];
	// Open5e paginates with ?page=N; follow the API's own next URL.
	let url = `${API}/${category}/?document__slug=${SRD_SLUG}&limit=${PAGE_SIZE}&format=json`;
	let guard = 0;
	while (url) {
		let body;
		let lastError;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				body = await getJson(url);
				lastError = undefined;
				break;
			} catch (e) {
				lastError = e;
				await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
			}
		}
		if (lastError) throw new Error(`${category} ${url}: ${lastError.message}`);
		results.push(...body.results);
		url = body.next ?? null;
		guard++;
		if (guard > 50) throw new Error(`${category}: too many pages`);
		if (url) await new Promise((r) => setTimeout(r, 250));
	}
	return results;
}

await mkdir(OUT_DIR, { recursive: true });

const meta = {
  source: 'Open5e API, document "wotc-srd" (System Reference Document 5.1)',
  sourceUrl: 'https://api.open5e.com',
  srdUrl: 'https://dndbeyond.com/srd',
  license: 'CC-BY-4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/legalcode',
  attribution:
    'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  fetchedAt: new Date().toISOString()
};

for (const category of CATEGORIES) {
  const { kept: rows, removed } = filterSrd(await fetchCategory(category));
  const payload = { meta, count: rows.length, results: rows };
  const file = path.join(OUT_DIR, `${category}.json`);
  await writeFile(file, JSON.stringify(payload));
  console.log(
    `${category}: ${rows.length} entries -> ${path.relative(ROOT, file)} (${removed.length} non-SRD records removed)`
  );
}

console.log('done');
