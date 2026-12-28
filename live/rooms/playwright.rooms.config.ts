import { defineConfig, devices } from '@playwright/test';

// Local rooms e2e. The repository Playwright config builds the SvelteKit app
// and is owned elsewhere, so this config points at a running Vite server.
const BASE_URL = process.env.ROOMS_APP_URL ?? 'http://127.0.0.1:5255';

export default defineConfig({
	testDir: '../../e2e',
	testMatch: 'rooms.spec.ts',
	fullyParallel: false,
	reporter: 'list',
	use: {
		baseURL: BASE_URL,
		trace: 'retain-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
