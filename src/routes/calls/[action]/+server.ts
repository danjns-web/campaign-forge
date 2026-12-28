import type { RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { handleCallsRequest } from '../../../../live/calls/handler.ts';
import type { CallEnv } from '../../../../live/calls/types.ts';

function callEnv(): CallEnv {
	return {
		REALTIME_APP_ID: typeof env.REALTIME_APP_ID === 'string' ? env.REALTIME_APP_ID : undefined,
		REALTIME_APP_SECRET:
			typeof env.REALTIME_APP_SECRET === 'string' ? env.REALTIME_APP_SECRET : undefined,
		CALL_MONTHLY_MINUTE_BUDGET:
			typeof env.CALL_MONTHLY_MINUTE_BUDGET === 'string' ? env.CALL_MONTHLY_MINUTE_BUDGET : undefined,
		CALL_MONTHLY_GB_BUDGET:
			typeof env.CALL_MONTHLY_GB_BUDGET === 'string' ? env.CALL_MONTHLY_GB_BUDGET : undefined,
		DB: env.DB
	};
}

export async function GET(event: RequestEvent) {
	return handleCallsRequest({ request: event.request, env: callEnv() });
}

export async function POST(event: RequestEvent) {
	return handleCallsRequest({ request: event.request, env: callEnv() });
}
