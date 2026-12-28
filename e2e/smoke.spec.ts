import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// 1x1 transparent PNG used only to test the optional local map background.
const TINY_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

test('home, attribution and compendium search', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle('Campaign Forge');
	await expect(page.getByRole('heading', { level: 1, name: 'Campaign Forge' })).toBeVisible();
	await expect(page.locator('footer')).toContainText('System Reference Document 5.1');
	await expect(page.locator('footer').getByRole('link', { name: 'Backup & restore' })).toBeVisible();

	await page.getByRole('link', { name: 'Compendium', exact: true }).first().click();
	await expect(page).toHaveURL(/\/compendium$/);
	await page.getByPlaceholder('Search monsters…').fill('goblin');
	const goblin = page.locator('a.entry-card', { hasText: 'Goblin' }).first();
	await expect(goblin).toBeVisible();
	await goblin.click();
	await expect(page.getByRole('heading', { name: 'Goblin', exact: true })).toBeVisible();
});

test('character creation and dice roll', async ({ page }) => {
	await page.goto('/characters/new');
	await page.getByLabel('Name', { exact: true }).fill('Arnav');
	await page.getByLabel(/^Class/).selectOption({ label: 'Fighter' });
	await page.getByLabel(/^Species/).selectOption({ label: 'Human' });
	await page.getByRole('button', { name: 'Create character' }).click();
	await expect(page).toHaveURL(/\/characters\/[0-9a-f-]+$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Arnav' })).toBeVisible();

	await page.goto('/dice');
	await page.getByRole('button', { name: 'd20', exact: true }).click();
	await expect(page.locator('.roll-ring')).toHaveText(/^\d+$/);
	await expect(page.locator('table').getByRole('cell', { name: /^d20 \[/ }).first()).toBeVisible();
});

test('playable sheet: damage, attack and level up survive a reload', async ({ page }) => {
	await page.goto('/characters/new');
	await page.getByLabel('Name', { exact: true }).fill('Sheet');
	await page.getByLabel(/^Class/).selectOption({ label: 'Fighter' });
	await page.getByLabel(/^Species/).selectOption({ label: 'Human' });
	await page.getByRole('button', { name: 'Create character' }).click();
	await expect(page).toHaveURL(/\/characters\/[0-9a-f-]+$/);

	const hp = page.getByTestId('hp-current');
	const start = Number(await hp.innerText());
	expect(start).toBeGreaterThan(1);
	await page.getByLabel('Amount', { exact: true }).fill('3');
	await page.getByRole('button', { name: 'Damage', exact: true }).click();
	await expect(hp).toHaveText(String(start - 3));

	await page.getByRole('button', { name: 'Add attack' }).click();
	await page.getByLabel('SRD weapon').selectOption({ label: 'Longsword' });
	await page.getByRole('button', { name: 'Add to sheet' }).click();
	await page.getByRole('button', { name: 'Roll Longsword attack' }).click();
	await expect(page.getByTestId('roll-total')).toHaveText(/^\d+$/);

	await page.getByRole('button', { name: 'Level up' }).click();
	await page.getByRole('button', { name: 'Go up to level 2' }).click();
	await expect(page.getByText('Level 2 Fighter')).toBeVisible();

	await page.reload();
	await expect(hp).not.toHaveText(String(start));
	await expect(page.getByRole('button', { name: 'Roll Longsword attack' })).toBeVisible();
	await expect(page.getByText('Level 2 Fighter')).toBeVisible();
});

test('campaign, campaign-linked VTT tools, keyboard, HP/conditions, background and reload', async ({
	page
}) => {
	await page.goto('/campaigns');
	await page.getByPlaceholder(/New campaign name/).fill('The Ashen Road');
	await page.getByRole('button', { name: 'Create campaign' }).click();
	await expect(page).toHaveURL(/\/campaigns\/[0-9a-f-]+$/);
	await expect(page.getByRole('heading', { level: 1, name: 'The Ashen Road' })).toBeVisible();

	await page.getByRole('link', { name: 'Battle map', exact: true }).click();
	await expect(page).toHaveURL(/\/vtt\?campaign=[0-9a-f-]+$/);
	await page.getByLabel('New battle map name').fill('Ashen gate');
	await page.getByRole('button', { name: 'Create map' }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'Ashen gate' })).toBeVisible();

	await page.getByRole('button', { name: 'Manual', exact: true }).click();
	await page.getByLabel('Manual token name').fill('Scout');
	await page.getByRole('button', { name: 'Add token', exact: true }).click();
	await expect(page.getByRole('button', { name: /Square 5, 5, Scout/ })).toBeVisible();

	await page.getByLabel('Current HP for Scout').fill('7');
	await page.getByLabel('Max HP for Scout').fill('12');
	await page.getByRole('button', { name: 'Set HP', exact: true }).click();
	await page.getByRole('button', { name: 'Poisoned', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Square 5, 5, Scout, HP 7/12 · Poisoned', exact: true })
	).toBeVisible();

	await page.getByRole('button', { name: 'Move Scout right', exact: true }).click();
	await expect(page.getByRole('button', { name: /Square 6, 5, Scout/ })).toBeVisible();

	// Keyboard movement and delete on the focused grid cell.
	await page.getByRole('button', { name: /Square 6, 5, Scout/ }).focus();
	await page.keyboard.press('ArrowDown');
	await expect(
		page.getByRole('button', { name: 'Square 6, 6, Scout, HP 7/12 · Poisoned', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: /Square 6, 6, Scout/ }).focus();
	await page.keyboard.press('Delete');
	await expect(page.getByRole('button', { name: /Square 6, 6, Scout/ })).toHaveCount(0);

	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Square 6, 6, Scout, HP 7/12 · Poisoned', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: 'Redo', exact: true }).click();
	await expect(page.getByRole('button', { name: /Square 6, 6, Scout/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(page.getByRole('button', { name: /Square 6, 6, Scout/ })).toBeVisible();

	// Fog toggle, undo/redo and player-view hiding.
	await page.getByRole('button', { name: 'Fog', exact: true }).click();
	await page.getByRole('button', { name: 'Square 1, 1', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Square 1, 1, fogged', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Square 1, 1', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Redo', exact: true }).click();
	await page.getByRole('button', { name: 'Player view', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Square 1, 1, fogged', exact: true })).toBeDisabled();
	await page.getByRole('button', { name: 'DM view', exact: true }).click();

	// Optional user-supplied background image, resized and stored locally.
	await page.getByLabel('Choose map background image').setInputFiles({
		name: 'table.png',
		mimeType: 'image/png',
		buffer: TINY_PNG
	});
	await expect(page.getByRole('button', { name: 'Remove map image', exact: true })).toBeVisible();
	await expect(page.locator('img.map-bg')).toBeVisible();
	const storedBackground = await page.evaluate(() => {
		const maps = JSON.parse(localStorage.getItem('campaign-forge:vtt-maps') ?? '[]');
		return String(maps[0]?.background ?? '').startsWith('data:image/');
	});
	expect(storedBackground).toBe(true);

	await page.reload();
	await expect(page.getByRole('heading', { level: 2, name: 'Ashen gate' })).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Square 6, 6, Scout, HP 7/12 · Poisoned', exact: true })
	).toBeVisible();
	await expect(page.locator('img.map-bg')).toBeVisible();
});

test('full backup export, invalid import rejection, merge and replace', async ({ page }) => {
	await page.goto('/campaigns');
	await page.getByPlaceholder(/New campaign name/).fill('Backup test');
	await page.getByRole('button', { name: 'Create campaign' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Backup test' })).toBeVisible();

	await page.goto('/backup');
	await expect(page.getByRole('heading', { level: 1, name: 'Backup & restore' })).toBeVisible();
	const exportButton = page.getByRole('button', { name: 'Download backup' });
	const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
	expect(download.suggestedFilename()).toMatch(/^campaign-forge-backup-\d{4}-\d{2}-\d{2}\.json$/);
	const backupText = readFileSync(await download.path(), 'utf8');
	const backup = JSON.parse(backupText);
	expect(backup.format).toBe('campaign-forge-backup');
	expect(backup.version).toBe(1);
	expect(backup.appVersion).toBe('0.5.0');
	expect(backup.data.campaigns[0].name).toBe('Backup test');
	expect(backup.data.settings).toHaveProperty('inviteCode');

	const chooser = page.getByLabel('Choose backup JSON file');
	await chooser.setInputFiles({
		name: 'broken.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify({ format: 'campaign-forge-backup', version: 99 }))
	});
	await expect(page.getByRole('alert')).toContainText('Unsupported backup version 99');
	await page.goto('/campaigns');
	await expect(page.getByRole('link', { name: 'Backup test', exact: true })).toBeVisible();

	await page.goto('/backup');
	await page.getByLabel('Choose backup JSON file').setInputFiles({
		name: 'campaign-forge-backup.json',
		mimeType: 'application/json',
		buffer: Buffer.from(backupText)
	});
	await expect(page.getByText('Valid backup', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Merge backup' }).click();
	await expect(page.getByRole('status')).toContainText('Merged backup');

	// Replace mode asks for confirmation and downloads a safety copy first.
	await page.getByLabel('Choose backup JSON file').setInputFiles({
		name: 'campaign-forge-backup.json',
		mimeType: 'application/json',
		buffer: Buffer.from(backupText)
	});
	await page.getByRole('button', { name: 'Replace', exact: true }).click();
	page.once('dialog', (dialog) => dialog.accept());
	const [safety] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Replace data' }).click()
	]);
	expect(safety.suggestedFilename()).toMatch(/^campaign-forge-safety-\d{4}-\d{2}-\d{2}\.json$/);
	await expect(page.getByRole('status')).toContainText('Restored 1 records');
	await page.goto('/campaigns');
	await expect(page.getByRole('link', { name: 'Backup test', exact: true })).toBeVisible();
});

test('battle table opens by direct URL', async ({ page }) => {
	const response = await page.goto('/vtt');
	expect(response?.status()).toBe(200);
	await expect(page).toHaveURL(/\/vtt$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Battle table' })).toBeVisible();
	await expect(page.getByLabel('New battle map name')).toBeVisible();
});

test('larger maps, pan and zoom, and an old saved 8 by 8 map', async ({ page }) => {
	await page.goto('/vtt');
	await page.getByLabel('New battle map name').fill('Long hall');
	await page.getByLabel('New map width in squares').fill('30');
	await page.getByLabel('New map height in squares').fill('20');
	await page.getByRole('button', { name: 'Create map' }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'Long hall' })).toBeVisible();
	await expect(page.getByText('30 by 20 squares · 0 tokens · 0 fogged squares')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Square 30, 20', exact: true })).toBeVisible();

	const zoomLabel = page.locator('.zoom-bar .num');
	const before = await zoomLabel.innerText();
	await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
	await expect(zoomLabel).not.toHaveText(before);
	await page.getByRole('button', { name: 'Fit map', exact: true }).click();

	const viewport = page.locator('.map-viewport');
	const box = await viewport.boundingBox();
	expect(box).toBeTruthy();
	if (box) {
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20);
		await page.mouse.up();
	}

	await page.evaluate(() => {
		localStorage.setItem(
			'campaign-forge:vtt-maps',
			JSON.stringify([
				{
					id: 'legacy-map',
					name: 'Old mill',
					campaignId: null,
					tokens: [
						{
							id: 'legacy-token',
							name: 'Guide',
							source: 'manual',
							refId: null,
							x: 1,
							y: 1
						}
					],
					fog: ['0,0'],
					background: null,
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z'
				}
			])
		);
	});
	await page.reload();
	await expect(page.getByRole('heading', { level: 2, name: 'Old mill' })).toBeVisible();
	await expect(page.getByText('8 by 8 squares · 1 tokens · 1 fogged squares')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Square 2, 2, Guide', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Square 1, 1, fogged', exact: true })).toBeVisible();
});

test('health endpoint answers with JSON from the Worker', async ({ request }) => {
	const response = await request.get('/api/health');
	expect(response.status()).toBe(200);
	expect(response.headers()['content-type']).toContain('application/json');
	// syncConfigured depends on whether INVITE_CODE is set, which it is not in CI.
	expect(await response.json()).toEqual({ ok: true, syncConfigured: expect.any(Boolean) });
});
