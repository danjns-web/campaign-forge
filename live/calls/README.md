# Call Worker

This folder holds the Worker code that talks to Cloudflare Realtime SFU.
The browser never sees the SFU app secret.

**Status: Realtime reachable, media verification pending.** A Serverless SFU app named
`campaign-forge` has been created. Its App ID and App Secret are stored as Worker
secrets, and the main Worker has been deployed. A Worker fetch-binding defect was
fixed: the join endpoint accepts memberships and publish now reaches Realtime. A
temporary diagnostic membership was removed afterwards. Full media negotiation, a
two-device call and a physical iPad camera/microphone test are still needed.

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

## Current setup and remaining checks

- The Serverless SFU app is named `campaign-forge`; no app values are committed.
- D1 is bound as `DB`. STUN uses `stun.cloudflare.com`; TURN is not configured
  because TURN keys are a separate Cloudflare setup.
- Test publishing and subscribing with two browser devices before a group session.
- Test the physical iPad camera and microphone, and review Cloudflare usage and
  billing. The local budget is only an estimate, not a bill.
