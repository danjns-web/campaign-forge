import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser } from '@playwright/test';

const ROOMS_HEALTH = 'http://127.0.0.1:8788/health';

let roomsWorker: ChildProcess | null = null;

async function roomsReady(): Promise<boolean> {
	try {
		const response = await fetch(ROOMS_HEALTH);
		return response.ok;
	} catch {
		return false;
	}
}

async function waitForRooms(timeoutMs = 20_000): Promise<void> {
	const start = Date.now();
	while (Date.now() - start < timeoutMs) {
		if (await roomsReady()) return;
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	throw new Error('The rooms Worker did not become ready on port 8788.');
}

test.beforeAll(async () => {
	if (await roomsReady()) return;
	roomsWorker = spawn(
		'npx',
		['wrangler', 'dev', '--local', '--port', '8788', '--ip', '127.0.0.1'],
		{
			cwd: fileURLToPath(new URL('../live/rooms', import.meta.url)),
			stdio: 'pipe',
			env: process.env
		}
	);
	await waitForRooms();
});

test.afterAll(async () => {
	if (!roomsWorker) return;
	roomsWorker.kill('SIGTERM');
	roomsWorker = null;
});

async function openRoomsPage(browser: Browser) {
	const context = await browser.newContext();
	const page = await context.newPage();
	return { context, page };
}

test('DM creates a room, player joins, DM approves, move is shared, unassigned move is blocked', async ({
	browser
}) => {
	const dm = await openRoomsPage(browser);
	const player = await openRoomsPage(browser);

	await dm.page.goto('/rooms');
	await dm.page.getByTestId('create-room').click();
	await expect(dm.page.getByTestId('join-link')).toBeVisible();
	const joinLink = await dm.page.getByTestId('join-link').inputValue();
	expect(joinLink).toMatch(/\/rooms\/[a-zA-Z0-9_-]+$/);

	await dm.page.getByTestId('token-name').fill('Hero');
	await dm.page.getByTestId('add-token').click();
	await expect(dm.page.getByTestId('room-board')).toContainText('Hero');

	await player.page.goto(joinLink);
	await player.page.getByTestId('display-name').fill('Aria');
	await player.page.getByTestId('enter-room').click();
	await expect(player.page.getByTestId('waiting-state')).toBeVisible();

	await expect(dm.page.getByTestId('approval-list')).toContainText('Aria');
	await dm.page.getByTestId('approve-player').click();
	await expect(player.page.getByTestId('room-board')).toBeVisible();
	await expect(player.page.getByTestId('room-board')).toContainText('Hero');

	await dm.page.getByRole('button', { name: 'Hero at 0, 0' }).click();
	await dm.page.getByTestId('cell-1-0').click();
	await expect(player.page.getByRole('button', { name: 'Hero at 1, 0' })).toBeVisible();

	await player.page.getByRole('button', { name: 'Hero at 1, 0' }).click();
	await player.page.getByTestId('cell-2-0').click();
	await expect(player.page.getByTestId('room-error')).toContainText('assigned');
	await expect(player.page.getByRole('button', { name: 'Hero at 1, 0' })).toBeVisible();
	await expect(dm.page.getByRole('button', { name: 'Hero at 1, 0' })).toBeVisible();

	await dm.context.close();
	await player.context.close();
});
