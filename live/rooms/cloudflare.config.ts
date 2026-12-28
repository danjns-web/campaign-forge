import { bindings, defineConfig, exports } from 'cf/config';

// Separate Worker for live rooms. SvelteKit's Cloudflare adapter cannot host
// Durable Objects, so this Worker owns one SQLite-backed Room object per room.
//
// Local:  cd live/rooms && npx cf dev
// Deploy: cd live/rooms && npx cf deploy
// Confirmed with `cf deploy --help` (Durable Object code-update flags). Do not
// deploy from this task.

export default defineConfig({
	accountId: 'fdfa93d15d26ca64d0898ef7df87b3cf',
	worker: {
		name: 'campaign-forge-rooms',
		compatibilityDate: '2026-12-01',
		compatibilityFlags: ['enable_ctx_exports'],
		entrypoint: './src/index.ts',
		env: {
			ROOM: bindings.durableObject({
				worker: 'campaign-forge-rooms',
				exportName: 'Room'
			})
		},
		exports: {
			Room: exports.durableObject({ storage: 'sqlite' })
		}
	}
});
