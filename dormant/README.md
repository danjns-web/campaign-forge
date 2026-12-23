# Dormant: Cloudflare Workers + D1 sync backend

Written 2026-12-15 for the original Cloudflare plan. Hosting moved to
OpenBot static sites the same day, and static hosting has no server runtime, so the sync
API was moved out of the build instead of deleted.

## What's here

- `api-routes/` — SvelteKit server endpoints (`/api/health`, `/api/characters`,
  `/api/characters/[id]`, `/api/history`). Invite-code gated, fail closed.
- `server-lib/auth.ts` — invite-code check + D1 row helpers
  (imports `cloudflare:workers`, which is why this cannot live in `src/` for a
  static build).
- Repo root also keeps the matching D1 schema in `migrations/`. The root
  `cloudflare.config.ts` was removed in the v5.1 tidy-up; restore it from git
  history (or recreate it) if a server backend comes back.

## To revive (only if a server backend comes back)

1. `git mv dormant/api-routes src/routes/api && git mv dormant/server-lib src/lib/server`
2. Swap the adapter in `vite.config.ts` back to `@sveltejs/adapter-cloudflare`
   (`npm i @sveltejs/adapter-cloudflare`), drop the esbuild publish step.
3. Restore `cloudflare.config.ts` from git history (it was removed in v5.1),
   `npx cf d1 create --name campaign-forge-db`, put the returned id into it,
   apply `migrations/`, set the secret: `npx cf secret put INVITE_CODE`.
4. `npx cf deploy`. CI deploy job template is in git history
   (`.github/workflows/ci.yml` @ ba10736).

The client side (`src/lib/sync.ts`) is still in the app but the active health
probe and Group sync UI were removed in v5.1, so nothing calls `/api` on the
static site. Characters and dice history remain local-first either way.