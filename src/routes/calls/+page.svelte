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
			Video calling is a draft and is not enabled yet. Cloudflare Realtime credentials and Worker
			bindings are needed before a call can join. Live rooms still work for map play without video.
		</p>
	</div>
</div>

<div class="card">
	<CallPanel />
</div>
