// Assembles dist-static/ for OpenBot site hosting (caps: 20 files, 2 MB
// total, 1 MB per file):
//
// - bundles the whole SvelteKit client graph (start + app + every chunk)
//   into ONE /app.js with esbuild
// - inlines the CSS as /app.css and rewrites index.html to boot from those
// - copies icons, robots.txt and the gzipped SRD data bundle
//
// OpenBot's host blocks service workers, so the app is online-only with
// local-first data: there is no offline shell or installable PWA claim.
// Run after `npm run build`. Publish dist-static/ with spaFallback: true.

import { build } from 'esbuild';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILD_DIR = path.join(ROOT, 'build');
const OUT_DIR = path.join(ROOT, 'dist-static');

const MAX_FILES = 20;
const MAX_TOTAL = 2 * 1024 * 1024;
const MAX_FILE = 1024 * 1024;

async function exists(p) {
	try {
		await stat(p);
		return true;
	} catch {
		return false;
	}
}

if (!(await exists(path.join(BUILD_DIR, 'index.html')))) {
	console.error('build/index.html missing - run `npm run build` first');
	process.exit(1);
}

// fresh output dir
await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });

const html = await readFile(path.join(BUILD_DIR, 'index.html'), 'utf8');
const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));

// locate the two Kit entry points referenced by the bootstrap script
const startMatch = html.match(/import\("\/_app\/immutable\/entry\/(start\.[^"]+\.js)"\)/);
const appMatch = html.match(/import\("\/_app\/immutable\/entry\/(app\.[^"]+\.js)"\)/);
const cssMatch = html.match(/<link href="(\/_app\/immutable\/assets\/[^"]+\.css)" rel="stylesheet">/);
if (!startMatch || !appMatch || !cssMatch) {
	console.error('could not find Kit entry points / css in index.html');
	process.exit(1);
}
const startPath = path.join(BUILD_DIR, '_app', 'immutable', 'entry', startMatch[1]);
const appPath = path.join(BUILD_DIR, '_app', 'immutable', 'entry', appMatch[1]);

// synthetic entry that reproduces Kit's bootstrap with static resolution
const entryPath = path.join(BUILD_DIR, '_publish-entry.js');
await writeFile(
	entryPath,
	[
		`import * as kit from ${JSON.stringify(startPath)};`,
		`kit.init(window.__cfBoot);`,
		`const app = await import(${JSON.stringify(appPath)});`,
		`kit.start(app, window.__cfElement);`,
		''
	].join('\n')
);

await build({
	entryPoints: [entryPath],
	bundle: true,
	format: 'esm',
	platform: 'browser',
	target: 'es2022',
	outfile: path.join(OUT_DIR, 'app.js'),
	logLevel: 'warning'
});
await rm(entryPath, { force: true });

// Vite leaves preload dep arrays ("../chunks/x.js", "./payload.x.js",
// "../nodes/x.js") in the bundle. esbuild already inlined those modules, so
// at runtime those URLs only produce failed modulepreload hints (the host's
// SPA fallback answers them with index.html -> MIME errors). Point them at
// /app.js itself: already loaded, so the browser dedupes and stays quiet.
// The "../assets/*.css" entries are rewritten to /app.css further down, where
// all route CSS is concatenated into one file.
const appJsPath = path.join(OUT_DIR, 'app.js');
let appJs = await readFile(appJsPath, 'utf8');
const before = appJs.length;
appJs = appJs
	.replace(/"\.\.\/(?:chunks|nodes)\/[^"]+"|"\.\/payload[^"]*"/g, '"app.js"')
	.replace(/"\.\.\/assets\/[^"]+\.css"/g, '"app.css"');
if (appJs.length !== before) {
	await writeFile(appJsPath, appJs);
	console.log('rewrote preload dep URLs to /app.js');
}

// css: SvelteKit forces cssCodeSplit back on, so the build emits one small
// CSS file per route. We concatenate ALL of them into a single /app.css and
// rewrite the "../assets/x.css" preload URLs baked into app.js to "app.css"
// (same URL as the <link> in index.html, so the browser dedupes and Kit's
// runtime never 404s onto the SPA fallback). Route styles are component-
// scoped (hashed selectors), so concatenation order is harmless.
const assetsSrc = path.join(BUILD_DIR, '_app', 'immutable', 'assets');
const cssFiles = (await readdir(assetsSrc)).filter((f) => f.endsWith('.css'));
const cssBlobs = [];
for (const f of cssFiles) {
	cssBlobs.push(`/* ${f} */\n${await readFile(path.join(assetsSrc, f), 'utf8')}`);
}
await writeFile(path.join(OUT_DIR, 'app.css'), cssBlobs.join('\n'));

// rewrite index.html: drop modulepreloads, point at /app.css, boot /app.js
const newHtml = html
	.replace(/\t*<link href="\/_app\/immutable\/[^"]+" rel="modulepreload">\n/g, '')
	.replace(cssMatch[0], '\t\t<link href="/app.css" rel="stylesheet">')
	.replace(
		/<script>[\s\S]*?<\/script>/,
		[
			'<script>',
			`\t\t\t\twindow.__cfBoot = { base: "", version: ${JSON.stringify(pkg.version)} };`,
			'',
			'\t\t\t\tconst element = document.currentScript.parentElement;',
			'\t\t\t\twindow.__cfElement = element;',
			'\t\t\t</script>',
			'\t\t\t<script type="module" src="/app.js"></script>'
		].join('\n')
	);
await writeFile(path.join(OUT_DIR, 'index.html'), newHtml);

// static extras
const copies = [
	['robots.txt', 'robots.txt'],
	['data-bundle.json', 'data-bundle.json']
];
for (const [from, to] of copies) {
	if (await exists(path.join(BUILD_DIR, from))) {
		await mkdir(path.dirname(path.join(OUT_DIR, to)), { recursive: true });
		await copyFile(path.join(BUILD_DIR, from), path.join(OUT_DIR, to));
	}
}

// verify hosting caps
async function walk(dir) {
	const out = [];
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) out.push(...(await walk(p)));
		else out.push(p);
	}
	return out;
}
const files = await walk(OUT_DIR);
let total = 0;
const rows = [];
for (const f of files) {
	const s = await stat(f);
	total += s.size;
	rows.push({ file: path.relative(OUT_DIR, f), kb: +(s.size / 1024).toFixed(1) });
}
rows.sort((a, b) => b.kb - a.kb);
console.table(rows);
console.log(`\n${files.length} files, ${(total / 1024).toFixed(0)} KB total`);
const problems = [];
if (files.length > MAX_FILES) problems.push(`too many files (${files.length} > ${MAX_FILES})`);
if (total > MAX_TOTAL) problems.push(`too big (${total} > ${MAX_TOTAL})`);
for (const f of files) {
	const s = await stat(f);
	if (s.size > MAX_FILE) problems.push(`${path.relative(OUT_DIR, f)} exceeds 1 MB`);
}
if (problems.length) {
	console.error('PUBLISH BLOCKED:', problems.join('; '));
	process.exit(1);
}
console.log('OK: within OpenBot hosting caps (20 files / 2 MB total / 1 MB per file)');