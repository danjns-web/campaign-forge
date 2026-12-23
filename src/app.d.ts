// See https://svelte.dev/docs/kit/types#app
declare global {
	namespace App {
		// Minimal D1 typings so we do not need @cloudflare/workers-types.
		interface D1PreparedStatement {
			bind(...values: unknown[]): D1PreparedStatement;
			first<T = unknown>(column?: string): Promise<T | null>;
			all<T = unknown>(): Promise<{ results: T[] }>;
			run(): Promise<{ success?: boolean }>;
		}
		interface D1Database {
			prepare(query: string): D1PreparedStatement;
		}
	}
}

export {};
