<script lang="ts">
	import CallPanel from '#lib/components/call/CallPanel.svelte';
</script>

<svelte:head>
	<title>Calls - Campaign Forge</title>
</svelte:head>

<div class="page-head">
	<div>
		<h1>Calls</h1>
		<p class="sub">
			Audio and video calling is configured through Cloudflare Realtime. Camera and microphone
			access is requested when you join. A real two-device and iPad test is still needed before
			relying on it for a session.
		</p>
	</div>
</div>

<div class="card">
	<CallPanel />
</div>
