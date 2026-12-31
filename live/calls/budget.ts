/**
 * Monthly usage guard for Realtime SFU calls.
 *
 * Cloudflare usage is not read. The Connection API pages used for this build
 * do not document a usage field set we can rely on, so this Worker counts
 * local session minutes in storage it owns.
 *
 * Gigabytes are a local estimate, not billed Cloudflare egress:
 * 0.012 GB per participant-minute (about 1.6 Mbit/s of assumed SFU egress).
 * That estimate is deliberately conservative for a small table group and is
 * well under the shared 1,000 GB monthly free allowance.
 */

import type { CallBudget, CallEnv, MonthUsage, RoomMember } from './types.ts';

export const DEFAULT_MONTHLY_MINUTE_BUDGET = 2000;
export const DEFAULT_MONTHLY_GB_BUDGET = 40;
export const ESTIMATED_GB_PER_PARTICIPANT_MINUTE = 0.012;
export const HEARTBEAT_WRITE_INTERVAL_MS = 30_000;
export const STALE_MEMBER_MS = 150_000;
export const MAX_CALL_MS = 4 * 60 * 60_000;
export const MAX_CALL_CONFIRM_GRACE_MS = 5 * 60_000;
export const CALL_LIMIT_ERROR = 'This call reached the 4 hour limit and has ended.';

export function monthKey(now: number): string {
	const d = new Date(now);
	const year = d.getUTCFullYear();
	const month = String(d.getUTCMonth() + 1).padStart(2, '0');
	return `${year}-${month}`;
}

export function parseBudget(env: CallEnv): CallBudget {
	return {
		monthlyMinutes: parsePositiveNumber(env.CALL_MONTHLY_MINUTE_BUDGET, DEFAULT_MONTHLY_MINUTE_BUDGET),
		monthlyGb: parsePositiveNumber(env.CALL_MONTHLY_GB_BUDGET, DEFAULT_MONTHLY_GB_BUDGET)
	};
}

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
	if (raw == null || raw === '') return fallback;
	const n = Number(raw);
	if (!Number.isFinite(n) || n <= 0) return fallback;
	return n;
}

export function estimateGb(minutes: number): number {
	return minutes * ESTIMATED_GB_PER_PARTICIPANT_MINUTE;
}

export function minutesBetween(from: number, to: number): number {
	if (to <= from) return 0;
	return (to - from) / 60_000;
}

export function liveMinutes(members: RoomMember[], now: number): number {
	let total = 0;
	for (const member of members) {
		total += minutesBetween(member.usageCountedUntil, now);
	}
	return total;
}

export function projectedUsage(stored: MonthUsage, members: RoomMember[], now: number): MonthUsage {
	const extraMinutes = liveMinutes(members, now);
	const minutes = stored.minutes + extraMinutes;
	return {
		month: stored.month,
		minutes,
		estimatedGb: stored.estimatedGb + estimateGb(extraMinutes)
	};
}

export interface BudgetDecision {
	allowed: boolean;
	reason: string | null;
	usage: MonthUsage;
	budget: CallBudget;
}

export function decideStartCall(usage: MonthUsage, budget: CallBudget): BudgetDecision {
	if (usage.minutes >= budget.monthlyMinutes) {
		return {
			allowed: false,
			reason: 'The monthly call minute budget is already used. New calls are refused until next month.',
			usage,
			budget
		};
	}
	if (usage.estimatedGb >= budget.monthlyGb) {
		return {
			allowed: false,
			reason:
				'The monthly call data budget is already used. New calls are refused until next month.',
			usage,
			budget
		};
	}
	return { allowed: true, reason: null, usage, budget };
}

const SECRET_KEYS = new Set([
	'secret',
	'appsecret',
	'app_secret',
	'realtime_app_secret',
	'realtime_sfu_bearer_token',
	'bearertoken',
	'bearer_token',
	'authorization',
	'appid',
	'app_id',
	'realtime_app_id'
]);

export function requestTriesToSendSecret(body: unknown, configuredSecret?: string): boolean {
	return scanForSecret(body, configuredSecret);
}

function scanForSecret(value: unknown, configuredSecret?: string): boolean {
	if (typeof value === 'string') {
		if (configuredSecret && value === configuredSecret) return true;
		return false;
	}
	if (Array.isArray(value)) {
		return value.some((item) => scanForSecret(item, configuredSecret));
	}
	if (value && typeof value === 'object') {
		for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
			if (SECRET_KEYS.has(key.toLowerCase())) return true;
			if (scanForSecret(nested, configuredSecret)) return true;
		}
	}
	return false;
}

export async function sha256Hex(text: string): Promise<string> {
	const data = new TextEncoder().encode(text);
	const digest = await crypto.subtle.digest('SHA-256', data);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(): string {
	const bytes = new Uint8Array(24);
	crypto.getRandomValues(bytes);
	return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
