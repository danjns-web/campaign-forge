import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Static SPA for OpenBot hosting: the app is client-only (ssr = false
			// in the root layout) and every unmatched route serves index.html.
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	build: {
		// One CSS file keeps the publish step simple; scripts/make-publish.mjs
		// bundles the JS graph into a single /app.js with esbuild (static
		// hosting caps a site at 20 files).
		cssCodeSplit: false
	}
});