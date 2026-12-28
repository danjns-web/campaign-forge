import { bindings, defineConfig } from 'cf/config';

// Worker configuration for Campaign Forge (Cloudflare Workers + D1).
// The SvelteKit adapter generates the worker entrypoint at build time;
// this file declares the worker name, account and its bindings.
//
// Secrets (set with `cf secret put`, never committed):
//   INVITE_CODE - the group's sync invite code. Sync endpoints fail closed
//                 when it is not set.
//   Realtime is not enabled: REALTIME_APP_ID / REALTIME_APP_SECRET are not
//   bound or configured yet. Add secret bindings before enabling calls.

export default defineConfig({
	accountId: 'fdfa93d15d26ca64d0898ef7df87b3cf',
	worker: {
		name: 'campaign-forge',
		compatibilityDate: '2026-12-01',
		env: {
			DB: bindings.d1({
				name: 'campaign-forge-db',
				id: '5f8430c2-fc77-4694-adb4-a9507e8a90a3'
			}),
			INVITE_CODE: bindings.secret()
		}
	}
});
