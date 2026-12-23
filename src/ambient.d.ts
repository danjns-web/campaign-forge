// Ambient declarations for virtual modules. Kept in a separate file (no
// top-level import/export) so TypeScript treats them as ambient modules.
// See https://svelte.dev/docs/kit/types#app.d.ts

declare module 'cloudflare:workers' {
	/**
	 * Worker environment bindings, typed minimally for v1. If Cloudflare's
	 * generated types (.cloudflare/types) ever end up in the tsconfig
	 * include, remove this declaration to avoid a clash.
	 */
	export const env: {
		DB?: App.D1Database;
		INVITE_CODE?: string;
		[key: string]: unknown;
	};
}
