// Fails when data-src/ holds any record, top-level or nested, that is not from
// the SRD 5.1. Runs before the unit tests (npm `pretest` hook), so CI runs it.
//
// Usage: node scripts/check-srd.mjs [directory]

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filterSrd } from './srd-filter.mjs';

const DIR = process.argv[2] ?? fileURLToPath(new URL('../data-src', import.meta.url));

const files = (await readdir(DIR)).filter((name) => name.endsWith('.json')).sort();
if (files.length === 0) {
	console.error(`no JSON files found in ${DIR}`);
	process.exit(1);
}

let failures = 0;
for (const name of files) {
	const { results } = JSON.parse(await readFile(path.join(DIR, name), 'utf8'));
	if (!Array.isArray(results) || results.length === 0) {
		console.error(`${name}: no results array`);
		failures++;
		continue;
	}
	for (const record of results) {
		for (const field of ['archetype', 'circles']) {
			if (record && typeof record === 'object' && field in record) {
				console.error(`${name}: "${record.name}" still has the "${field}" label`);
				failures++;
			}
		}
	}
	for (const { path: where, name: record, source } of filterSrd(results).removed) {
		console.error(`${name}: ${where} "${record}" is from "${source}", not the SRD 5.1`);
		failures++;
	}
}

if (failures > 0) {
	console.error(`\n${failures} problem(s): data-src/ must contain SRD 5.1 records only`);
	process.exit(1);
}
console.log(`data-src: ${files.length} files, SRD 5.1 records only`);
