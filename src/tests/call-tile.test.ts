import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import CallTile from '../lib/components/call/CallTile.svelte';
import type { CallTile as CallTileData } from '../lib/calls/types.ts';

const stream = {} as MediaStream;
const baseTile: CallTileData = {
	id: 'remote-member',
	displayName: 'Dan',
	self: false,
	stream,
	cameraOff: true,
	muted: false
};

async function renderTile(overrides: Partial<CallTileData> = {}): Promise<string> {
	const output = await render(CallTile, {
		props: { tile: { ...baseTile, ...overrides } }
	});
	return output.body;
}

describe('call tile audio', () => {
	it('keeps a separate audio player when a remote camera is off', async () => {
		const body = await renderTile();
		expect(body).toContain('<audio');
		expect(body).toContain('aria-label="Dan audio"');
	});

	it('does not add a separate audio player for the local camera-off tile', async () => {
		const body = await renderTile({ self: true });
		expect(body).not.toContain('<audio');
	});
});
