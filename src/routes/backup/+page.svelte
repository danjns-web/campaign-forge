<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		backupCounts,
		parseBackup,
		serializeBackup,
		type BackupFile
	} from '#lib/core/backup.ts';
	import {
		applyBackupFile,
		createBackupFile,
		currentBackupCounts,
		type RestoreMode
	} from '#lib/stores/backup.ts';

	let counts = $state(currentBackupCounts());
	let preview = $state<BackupFile | null>(null);
	let previewName = $state('');
	let mode = $state<RestoreMode>('merge');
	let message = $state<{ ok: boolean; text: string } | null>(null);
	let fileError = $state('');
	let fileInput = $state<HTMLInputElement | undefined>(undefined);

	const previewCounts = $derived(preview ? backupCounts(preview.data) : null);

	onMount(() => {
		counts = currentBackupCounts();
	});

	function stamp(): string {
		return new Date().toISOString().slice(0, 10);
	}

	function download(file: BackupFile, filename: string) {
		const blob = new Blob([serializeBackup(file)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.style.display = 'none';
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function onExport() {
		fileError = '';
		try {
			download(createBackupFile(), `campaign-forge-backup-${stamp()}.json`);
			message = {
				ok: true,
				text: `Downloaded a full backup of ${counts.total} local records.`
			};
		} catch (error) {
			message = {
				ok: false,
				text: error instanceof Error ? error.message : String(error)
			};
		}
	}

	function clearPreview() {
		preview = null;
		previewName = '';
		fileError = '';
		if (fileInput) fileInput.value = '';
	}

	async function onPick(files: FileList | null) {
		message = null;
		fileError = '';
		preview = null;
		if (!files || files.length === 0) return;
		const file = files[0];
		try {
			const parsed = parseBackup(await file.text());
			preview = parsed;
			previewName = file.name;
		} catch (error) {
			fileError = error instanceof Error ? error.message : String(error);
			if (fileInput) fileInput.value = '';
		}
	}

	function statsLine(result: NonNullable<ReturnType<typeof applyBackupFile>>): string {
		if (!result.stats) return '';
		const rows = [
			result.stats.characters,
			result.stats.campaigns,
			result.stats.homebrew,
			result.stats.diceHistory,
			result.stats.battleMaps
		];
		const added = rows.reduce((sum, r) => sum + r.added, 0);
		const updated = rows.reduce((sum, r) => sum + r.updated, 0);
		const kept = rows.reduce((sum, r) => sum + r.kept, 0);
		return ` ${added} added, ${updated} updated, ${kept} already present.`;
	}

	function onRestore() {
		if (!preview) return;
		const incoming = backupCounts(preview.data);
		fileError = '';
		if (mode === 'replace') {
			const ok = confirm(
				`Replace all data on this device with this backup?\n\n` +
					`Incoming: ${incoming.total} records (${incoming.characters} characters, ${incoming.campaigns} campaigns, ${incoming.homebrew} homebrew, ${incoming.diceHistory} rolls, ${incoming.battleMaps} maps).\n` +
					`Current: ${counts.total} records.\n\n` +
					`A safety copy of current data downloads before anything changes.`
			);
			if (!ok) return;
			// Safety copy first: replace mode removes records not present in the backup.
			download(createBackupFile(), `campaign-forge-safety-${stamp()}.json`);
		}
		try {
			const result = applyBackupFile(preview, mode);
			counts = currentBackupCounts();
			if (mode === 'merge') {
				message = {
					ok: true,
					text: `Merged backup (${result.counts.total} records now saved).${statsLine(result)}`
				};
			} else {
				message = {
					ok: true,
					text: `Restored ${result.counts.total} records. A safety copy of the previous data was downloaded.`
				};
			}
			clearPreview();
		} catch (error) {
			message = {
				ok: false,
				text: error instanceof Error ? error.message : String(error)
			};
		}
	}
</script>

<svelte:head>
	<title>Backup &amp; restore - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Backup &amp; restore</h1>
		<p class="sub">
			One JSON file for every Campaign Forge record on this device. Nothing is uploaded.
		</p>
	</div>
</div>

{#if message}
	<p class="small {message.ok ? 'ok' : 'error'}" role="status">{message.text}</p>
{/if}

<div class="grid cols-2">
	<div class="card">
		<div class="sect">Export full backup</div>
		<p class="muted small">
			Characters, campaigns (party, journal, encounters), homebrew, dice history, settings and
			battle maps — including token HP, conditions and map backgrounds.
		</p>
		<dl class="count-list">
			<div><dt>Characters</dt><dd class="num">{counts.characters}</dd></div>
			<div><dt>Campaigns</dt><dd class="num">{counts.campaigns}</dd></div>
			<div><dt>Homebrew</dt><dd class="num">{counts.homebrew}</dd></div>
			<div><dt>Dice rolls</dt><dd class="num">{counts.diceHistory}</dd></div>
			<div><dt>Battle maps</dt><dd class="num">{counts.battleMaps}</dd></div>
		</dl>
		<button class="btn btn-primary" onclick={onExport}>
			<Icon name="download" size={17} /> Download backup
		</button>
		<p class="field-hint">
			Keep the file somewhere safe. It contains your local invite code if one is saved on this
			device.
		</p>
	</div>

	<div class="card">
		<div class="sect">Restore from backup</div>
		<p class="muted small">
			Choose a Campaign Forge backup JSON file. The whole file is checked before anything changes.
		</p>
		<button class="btn" onclick={() => fileInput?.click()}>
			<Icon name="upload" size={17} /> Choose backup file
		</button>
		<input
			bind:this={fileInput}
			class="visually-hidden"
			type="file"
			accept=".json,application/json"
			aria-label="Choose backup JSON file"
			onchange={(e) => onPick((e.target as HTMLInputElement).files)}
		/>

		{#if fileError}
			<p class="error small" role="alert">{fileError}</p>
		{/if}

		{#if preview && previewCounts}
			<div class="preview">
				<strong>Valid backup</strong>
				<p class="small muted" style="margin:0.2rem 0 0.55rem">
					{previewName} · exported {new Date(preview.exportedAt).toLocaleString()} · app
					{preview.appVersion}
				</p>
				<p class="small num" style="margin:0 0 0.65rem">
					{previewCounts.characters} characters · {previewCounts.campaigns} campaigns ·
					{previewCounts.homebrew} homebrew · {previewCounts.diceHistory} rolls ·
					{previewCounts.battleMaps} maps
				</p>

				<span class="flabel">Restore mode</span>
				<div class="seg" role="group" aria-label="Restore mode">
					<button
						class:on={mode === 'merge'}
						aria-pressed={mode === 'merge'}
						onclick={() => (mode = 'merge')}>Merge</button
					>
					<button
						class:on={mode === 'replace'}
						aria-pressed={mode === 'replace'}
						onclick={() => (mode = 'replace')}>Replace</button
					>
				</div>
				<p class="field-hint" style="margin:0.45rem 0 0.7rem">
					{#if mode === 'merge'}
						Adds missing records and updates matching ids only when the backup is newer. Nothing is
						deleted; your local invite code is kept if set.
					{:else}
						Replaces everything on this device with the backup. A safety copy of current data
						downloads first.
					{/if}
				</p>
				<div class="row">
					<button class="btn btn-primary" onclick={onRestore}>
						<Icon name="check" size={16} /> {mode === 'merge' ? 'Merge backup' : 'Replace data'}
					</button>
					<button class="btn btn-ghost" onclick={clearPreview}>Cancel</button>
				</div>
			</div>
		{/if}

		<p class="field-hint">
			Homebrew-only exports from the Homebrew page are a different format and are imported there.
		</p>
	</div>
</div>

<style>
	.count-list {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0;
		margin: 0.7rem 0 0.9rem;
	}
	.count-list > div {
		display: contents;
	}
	.count-list dt,
	.count-list dd {
		margin: 0;
		padding: 0.42rem 0;
		border-top: 1px solid var(--line);
	}
	.count-list dt {
		color: var(--muted);
		font-size: 0.9rem;
	}
	.count-list dd {
		text-align: right;
		font-weight: 700;
	}
	.preview {
		border-top: 1px solid var(--line);
		margin-top: 0.9rem;
		padding-top: 0.85rem;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
</style>
