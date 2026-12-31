/** Browser call timing limits. Keep these in step with live/calls/budget.ts. */
export const HIDDEN_LEAVE_MS = 2 * 60_000;
export const IDLE_PROMPT_MS = 30 * 60_000;
export const IDLE_COUNTDOWN_MS = 60_000;
export const MAX_CALL_MS = 4 * 60 * 60_000;
export const MAX_CALL_COUNTDOWN_MS = 5 * 60_000;

export const POLL_INTERVAL_MS = 2_500;
export const MAX_POLL_FAILURES = 3;

export const HIDDEN_LEFT_MESSAGE =
	'You left the call because the screen was locked or the app was in the background.';
