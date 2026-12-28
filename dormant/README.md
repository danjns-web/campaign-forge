# Dormant code: none

This folder used to hold the Cloudflare Workers + D1 sync backend while the app
was hosted as a static site. The backend went live again on 2026-12-28, so
nothing here is dormant any more:

- API routes: `src/routes/api/`
- Invite-code check and D1 access: `src/lib/server/auth.ts`
- Worker and D1 configuration: `cloudflare.config.ts`
- D1 schema: `migrations/`

See the main `README.md` for how hosting and sync work now.
