// Tiny static file server with SPA fallback, for testing dist-static/
// locally the way OpenBot hosting serves it (unknown paths -> index.html).
// Usage: node scripts/serve-static.mjs [port]

import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist-static/', import.meta.url));
const PORT = Number(process.argv[2] ?? 4174);

const TYPES = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.webmanifest': 'application/manifest+json',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.txt': 'text/plain',
	'.ico': 'image/x-icon'
};

createServer((req, res) => {
	const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
	let file = join(ROOT, normalize(urlPath));
	if (!file.startsWith(ROOT)) {
		res.writeHead(403).end('forbidden');
		return;
	}
	if (!existsSync(file) || statSync(file).isDirectory()) {
		// SPA fallback: serve index.html for unknown paths
		file = join(ROOT, 'index.html');
	}
	const type = TYPES[extname(file)] ?? 'application/octet-stream';
	res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
	createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`serving dist-static on http://localhost:${PORT}`));