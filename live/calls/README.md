# Call Worker

This folder holds the Worker code that talks to Cloudflare Realtime SFU.
The browser never sees the SFU app secret.

**Status: draft, not enabled.** No Realtime app, credentials or Worker bindings
are configured in the current deployment. Joining returns a configuration error;
the map and live-room features do not depend on video working.

## Secrets

Set these as Worker secrets. Do not put them in browser code or in committed files.

- `REALTIME_APP_ID`
- `REALTIME_APP_SECRET`

Optional Worker variables, with defaults used when they are unset:

- `CALL_MONTHLY_MINUTE_BUDGET` default `2000`
- `CALL_MONTHLY_GB_BUDGET` default `40`

Both defaults sit well under the shared 1,000 GB monthly free egress allowance.

## Usage guard

A new join is refused when the configured monthly minute budget or gigabyte
budget is already used.

Cloudflare usage is not read. The SFU pages used for this build do not give a
usage API field set this Worker can trust, so the Worker counts local session
minutes in D1 tables it creates (`call_usage`, `call_members`).

Gigabytes are a local estimate: `0.012` GB per participant-minute. That is not
billed Cloudflare egress. If D1 is reset, the local count starts again.

## What still has to happen in Cloudflare

1. Create a Serverless SFU app in the dashboard, or with a token that has
   Realtime permission. The current login used for this repo does not include
   that permission, so this code does not create the app.
2. Save the App ID and App Secret.
3. Put those values on the Worker as `REALTIME_APP_ID` and `REALTIME_APP_SECRET`.
4. Bind D1 as `DB` (already used by the rest of the app).
5. STUN uses `stun.cloudflare.com`. TURN is not configured here, because TURN
   keys are a separate Cloudflare setup.

Until those secrets exist, `/calls` can load, but joining a room returns a
configuration error.
