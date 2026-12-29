# Build log

Running log of what was built, tried and decided. Newest first.

## 2026-12-29: Realtime fetch binding fix

- Fixed the Worker passing an unbound `fetch` function to the SFU client, which caused
  `Illegal invocation` before Realtime could be contacted. The client now calls
  `globalThis.fetch` with the correct receiver, and a join-and-publish regression test
  covers the behavior.
- Removed the temporary diagnostic response code. The live join-and-publish check now
  reaches Realtime and returns a specific SDP validation error for the deliberately
  incomplete test SDP; this confirms API connectivity, not media playback.
- Validation: 224/224 unit tests, svelte-check 0 errors / 0 warnings, production build
  and 9/9 Playwright tests. The fixed Worker is deployed. A real two-device call and
  physical iPad camera/microphone test remain pending.

## 2026-12-28: Realtime configured for calls

- Activated Cloudflare Realtime with Dan's approval; checkout showed $0 due today. Created the Serverless SFU app `campaign-forge`, stored its App ID and App Secret as Worker secrets, added bindings and deployed.
- Updated the call page and docs to distinguish a configured service from verified media. A safe configuration probe and join check passed; the test membership was removed.
- Validation: 223/223 unit tests, svelte-check 0 errors / 0 warnings, production build and 9/9 Playwright tests. Local preview emits a non-fatal warning about missing dummy Realtime secrets.
- Remaining: a two-device media call, a physical iPad camera/microphone test and a Cloudflare usage/billing review.

## 2026-12-28: camera-off audio playback fix

- Fixed remote call tiles so camera-off or audio-only participants keep an audio player instead of losing their voice with the picture.
- Added two regression tests and enabled Svelte compilation in the existing Vitest config.
- Validation: 223/223 unit tests, svelte-check 0 errors / 0 warnings, production build and 9/9 Playwright tests.
- Video remains a disabled draft pending Cloudflare Realtime setup and Dan's approval; no paid service was enabled.

## 2026-12-28 — larger maps, live rooms and a disabled video draft

- Added larger map controls, pan/zoom and token/image editing while retaining old saved maps.
- Added live DM/player rooms with approval, token ownership, pointers and fog-safe views. The separate `campaign-forge-rooms` Worker is deployed at `https://campaign-forge-rooms.danjns.workers.dev`; its health check passes.
- Hardened room privacy so hidden token IDs are omitted from player assignments. Call polling now sends member credentials in POST bodies, and an unconfigured call does not prompt for camera access first.
- Video is a draft only: Realtime credentials, bindings and any required payment approval are still pending. The app and room UI say so explicitly.
- Validation: 221/221 unit tests, svelte-check clean, production build and 9/9 Playwright tests. Live desktop and 390 px mobile checks passed for the main app, Rooms and sync health. A two-device live-room trial and real iPad camera test are still unchecked.

## 2026-12-28 — playable sheet, SRD-only data, MIT licence, CI repair

- Fixed maximum HP (Constitution at every level) and Passive Perception.
- Character sheets now track HP, death saves, hit dice, rests, attacks, spells,
  features, SRD subclasses and level-up.
- Removed non-SRD subclasses, one subrace and spell subclass labels. Added an
  SRD-only check to `npm test`.
- Added an MIT licence for the code. SRD text remains CC-BY-4.0.
- CI had failed since the Cloudflare move because it still packaged the old
  static site. Playwright now runs against the Cloudflare build.
- Checks: svelte-check 0 errors / 0 warnings, 193/193 unit tests, 7/7 Playwright, GitHub CI run 52374766788 passed.
- Deployed to `https://campaign-forge.danjns.workers.dev`. Live phone and desktop checks: a level 5 fighter with Constitution 16 shows 49 HP, damage and a longsword attack work, and the live rules data has only the 12 SRD subclasses.

## 2026-12-28 — Cloudflare Workers + D1 deployed; sync off until invite code

- Restored the dormant API routes and server library, switched to the Cloudflare adapter, created D1 database `campaign-forge-db` and applied the initial schema.
- Cloudflare browser sign-in succeeded with narrowed scopes; no API token used.
- Deployed `campaign-forge` at `https://campaign-forge.danjns.workers.dev`. The invite code was saved securely and set on Cloudflare; sync is enabled.
- Live checks: home and characters pages load; `/api/health` returns `{"ok":true,"syncConfigured":true}`; Group sync card shows invite input and Sync now.
- Validation: 115/115 unit tests, svelte-check 0 errors / 0 warnings, production build green.

## 2026-12-21 — v5.1 tidy-up: visible storage failures, sync-probe removal, dead code

A review-only sweep came first, then the approved cleanup. No dependency
updates, UI polish or accessibility label fixes yet; those stay held.

- **Storage failures are no longer silent.** Characters, campaigns, homebrew and
  dice history now roll back their in-memory state and report a clear error when
  localStorage is full or blocked. A global banner in the layout shows the
  reason with a "Download a backup" link and a dismiss button. Verified live by
  stubbing `localStorage.setItem` to throw for the characters key: the form
  stays put, the banner appears, and no partial save is kept.
- **Dormant sync probe removed.** The Characters page no longer fetches
  `/api/health` or shows a Group sync card; `healthCheck`, `setInviteCode` and
  the root `cloudflare.config.ts` are gone. The dormant Workers + D1 code stays
  under `dormant/`, and its README now says the worker config was removed.
- **Dead code and assets removed.** Unused `searchEntries`, `allCharacters`,
  the PWA icon PNGs (`icon-192`, `icon-512`, `icon-512-maskable`,
  `apple-touch-icon`) and `scripts/make_icons.py` are deleted; `make-publish`
  no longer copies an icons directory. Compendium, combat and VTT monster
  search now share one tested `searchItems` helper (`src/lib/core/search.ts`,
  5 new unit tests).
- **Repo hygiene.** GitHub description refreshed from "SvelteKit PWA +
  Cloudflare Workers/D1" to the local-first static OpenBot app. Bundle is now
  **5 files / 829,198 bytes (~810 KB)**, inside the hosting caps.
- **Validation.** **115/115 unit tests** (8 files), svelte-check **0 errors /
  0 warnings**, production build, `make-publish` and **4/4 Playwright tests**
  pass. CI run `50801194304` on commit `e88ec55` is green.
- **Release.** `replace_site` kept the existing URL with `spaFallback: true`;
  expiry is **2027-01-20T12:32:51Z**. Live mobile (390×844) smoke passed with no
  console/page errors or overflow: home, storage-failure banner, no
  `/api/health` request, compendium search, VTT token add and the backup page.

## 2026-12-20 — v5: backup/restore, online-only truth, battle-table QoL + smoke tests

- **Backup & restore** (`/backup`, linked from home and footer): one
  `campaign-forge-backup` v1 JSON file holds characters, campaigns (party,
  journal, encounters), homebrew, dice history, settings (local invite code) and
  battle maps (tokens, HP/conditions, fog, backgrounds), plus `exportedAt` and
  `appVersion`. Uploads are validated as a whole file before anything changes,
  then previewed with record counts. **Merge** keeps the newer `updatedAt` per
  matching id (local wins ties), never deletes, unions dice history by roll
  fingerprint (cap 100) and keeps the local invite code unless empty.
  **Replace** asks for confirmation, downloads a safety copy first, swaps every
  store and rolls back on storage failure. Corrupt, partial, wrong-format and
  unknown-version files are rejected with clear errors and no data changes.
  The v5 pass also tightened validation of map tokens (HP pairs, SRD conditions,
  backgrounds) and character drafts.
- **Offline honesty, no host change**: OpenBot's CSP blocks service workers, so
  the old offline shell never ran live. Removed `static/sw.js`,
  `static/manifest.webmanifest`, SW registration and PWA meta tags;
  `make-publish` no longer copies them. README, PLAN and page copy now say
  local-first / online-only. Sync, invites and accounts remain dormant.
- **Battle-table QoL**: per-map in-memory undo/redo (40 steps, reset on reload)
  for token, fog, HP, condition and background edits, with buttons and
  Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z; keyboard grid movement, Delete/Backspace and
  visible focus; optional editable token HP and SRD 5.1 condition markers
  (table-side metadata only, no rules automation); optional user-supplied
  PNG/JPEG/WebP backgrounds (input ≤ 12 MB, resized to 1200 px, compressed under
  900,000 data-URL characters) kept in localStorage and removable, with no
  bundled third-party art. v4 maps upgrade cleanly with empty HP/conditions and
  no background. Caught and fixed a real Svelte 5 bug where `<input type=number>`
  yields numbers so HP binding called `.trim()` on a number.
- **Automated smoke tests**: added Playwright Chromium with four tests — home +
  attribution + compendium search; character creation + dice; campaign-linked
  VTT (tokens, keyboard, HP/conditions, undo/redo, fog/player view, background
  upload and reload); backup export, invalid-file rejection, merge and replace.
  `scripts/serve-static.mjs` serves `dist-static/` with SPA fallback for both
  local runs and CI (`test:e2e` builds + assembles first).
- **Validation**: **110/110 unit tests** (7 files), svelte-check **0 errors /
  0 warnings**, production build, `make-publish` and **4/4 Playwright tests**
  pass locally. CI run `50673282621` on commit `c639b12` is green, including
  Chromium install and Playwright against the static bundle.
- **Release**: `dist-static/` is **9 files / 846,307 bytes (~827 KB)**, inside
  the 20-file / 2 MB / 1 MB-per-file caps. `replace_site` kept the existing URL
  with `spaFallback: true`; expiry is **2027-01-19T20:04:34Z**. Live checks at
  1440×900 and 390×844 verified: no console/page errors, no horizontal overflow
  on home, backup and VTT; compendium search → Goblin detail; campaign link →
  `/vtt?campaign=…` and back-link; VTT HP/condition labels, keyboard move,
  undo/redo, fog/player view, user background stored and persisted on reload;
  backup export (format + contents), bad-version rejection and merge. Verified
  live page has no service-worker registrations or manifest links, and the
  exported backup contains the campaign, map, HP and background.

## 2026-12-20 — v4: original battle table + responsive/release audit

- Built `/vtt` as an original 8×8 virtual tabletop layer: multiple saved maps,
  party-character, SRD-monster, homebrew-creature/NPC and manual tokens, with
  click-to-move, arrow controls, removal, fog painting, individual reveal,
  reveal-all and player-view preview. Maps persist per device under
  `campaign-forge:vtt-maps`; campaign links use `/vtt?campaign={id}` to filter
  maps and party tokens. Sync, invites, live sync and accounts remain dormant.
- The grid, tokens and fog are original implementation. No external VTT code or
  map art was copied; SRD 5.1 content remains CC-BY-4.0 with the app's required
  Wizards of the Coast attribution.
- Browser audit covered create/select/delete maps, all token sources, movement,
  removal, fog/reveal/player view, campaign filtering, reload persistence and
  existing dice controls. Temporary audit tokens and dice history were removed;
  the app's empty default map remains when the table is opened.
- Responsive fixes: the phone tab bar wraps to two readable rows, and grid cells
  keep 44×44 touch targets while scrolling inside their card on narrow screens.
  Desktop (1440×900) and phone (390×844) checks found no page overflow.
- Validation: **96/96 tests**, svelte-check **0 errors / 0 warnings**, production
  build green. Commit `cfa2f16` passed CI run `50628664885`.
- `dist-static` contains **12 files / 806,982 bytes (~788 KB)**, within the
  hosting caps. `replace_site` kept the existing URL with `spaFallback: true` and
  reset expiry to **2027-01-19**. Live desktop/mobile checks covered VTT tokens,
  fog/player view, responsive layout and a d20 regression roll.

## 2026-12-20 — v3: sheet-side rolls + complete audit/release

- Requested: D&D Beyond-style rolling while viewing a character sheet, a full
  button audit, and a UI/UX check.
- Character sheets now roll manual d20s and ability/save/skill/initiative checks
  without navigation. Normal/Advantage/Disadvantage persist locally and recent
  history appears at the top. Quick non-d20 rolls stay normal; d20 mode behavior
  has regression coverage in `src/tests/dice.test.ts`.
- Fixed homebrew and character edit loading (`structuredClone` on reactive store
  proxies caused a 500; JSON-safe copies fixed it), literal character-list URLs,
  and added accessible names and toggle states.
- Audited compendium categories/search/details, dice pool/custom/quick rolls and
  history clearing, character edit/delete, campaign party/journal/encounter and
  campaign deletion, homebrew export/import/edit/delete, and combat Homebrew adds.
- UI/UX fixes: 44px touch targets, a single-row phone sheet-mode picker, a visible
  phone compendium category grid, and Edit/Delete controls on item detail pages.
  Desktop (1440x900) and phone (390x844) reviews found no page overflow.
- Validation: **88/88 tests**, svelte-check **0 errors / 0 warnings**, production
  build green. Commit `b272a4b` passed CI run `50608002399`.
- `dist-static` contains **12 files / 776,966 bytes**, within the hosting caps.
  Local static-bundle smoke passed for home, compendium search/details, deep links
  and dice. `replace_site` kept the live URL and reset expiry to **2027-01-19**.
  Live checks covered mobile compendium/dice and temporary-character sheet rolls
  (manual d20, advantage ability and skill); the test character was deleted.

## 2026-12-15 — v2: homebrew, campaigns, combat tracker + full UI redesign

Brief: finish the whole plan and replace the UI.
Two jobs: finish the v2 scope, replace the look.

### UI redesign ("candlelit tavern")

- Before/after audit screenshots of every page at 1280x800 + 390x844 in
  `ui-audit/` (`before-*` / `after-*`).
- New design system in `app.css`: warm near-black bg, parchment statblock
  surfaces, gold accent, crimson/moss semantics, serif display stack
  (Palatino/Iowan/Georgia), design tokens for everything.
- Emoji gone: `Icon.svelte` inline SVG set (d20, book, shield, dice, banner,
  flask, notes…), `Statblock.svelte` renders SRD + homebrew monsters/NPCs.
- Mobile nav was overflowing ("Compendiu…"): phones now get an app-style
  bottom tab bar (fixed, safe-area aware, 52px targets), top nav keeps the
  brand only. Verified live at 390x844.

### v2 features

- **Homebrew**: `/homebrew` editor + detail pages for monsters, NPCs, magic
  items (`core/custom.ts` types + `validateCustom`, localStorage store,
  export/import JSON). Custom monsters/NPCs merge into the compendium Monsters
  tab and items into Magic Items with a "homebrew" badge; `/homebrew/…` are
  the canonical edit/delete pages.
- **Character sheets**: skill proficiency picking (from the SRD class's
  `prof_skills` choice text), spell slot tracking (slot tables parsed from the
  SRD class `table` markdown; Warlock pact magic reuses slot key 1), equipment
  list, all backfilled into old drafts by `normalizeDraft` on read.
- **Campaigns**: `/campaigns` list + detail: party membership (checkboxes),
  journal notes CRUD, encounter list. Combat tracker at
  `/campaigns/[id]/combat/[eid]`: initiative sorted desc (stable, ties keep
  insertion order since SRD leaves ties to the DM), round/turn nav, roll
  initiative, add from party/SRD/homebrew/manual, HP tracking with bar,
  condition chips. `core/combat.ts`, pure + tested.
- 86/86 tests (was 40), svelte-check 0 errors / 0 warnings.

### Publishing under the caps

- SvelteKit forces `cssCodeSplit` back on, so the build emitted 12 route CSS
  files → 24 publish files, over the 20-file cap. make-publish now
  concatenates all route CSS into one `/app.css` and rewrites Kit's
  `../assets/*.css` preload URLs to it (component-scoped selectors make the
  order harmless). 12 files / 743 KB, within caps.
- Deployed via `replace_site` (same URL, expiry reset to 2027-01-14), then a
  live screenshot audit of every page desktop + mobile with seeded demo data.
  The empty-cards compendium shot turned out to be a hydration-timing artefact
  of the capture, not a bug (re-shot after content wait, fine).

## 2026-12-15 — dice pool picker

- Requested: select which dice to roll, e.g. two D6 and a D4.
- /dice gets a pool picker: steppers for d4/d6/d8/d10/d12/d20/d100(%) and a
  modifier stepper (±50), one "Roll pool" action fires every selected die.
  Result shows per-die breakdown chips plus the total; the history entry
  records the pool notation and total. Notation roller, quick buttons and
  advantage/disadvantage unchanged. 44x44px tap targets, grid collapses on
  narrow screens for iPad/phone.
- Core: `poolFromCounts`, `poolNotation`, `rollPool` in dice.ts, pure with the
  RNG injected. `PoolRollResult extends RollResult`, so the history store and
  the dormant sync push needed no changes.
- 8 new tests (40 total), svelte-check clean, replace_site to the same URL
  (expiry 2027-01-14).
- Live mobile-viewport smoke (390x844, ego-browser + CDP emulation): picked
  1d4+2d6+3, rolled total 15 = 2+6+4+3, chips and history row correct,
  d20-advantage regression kept-14, no horizontal overflow, attribution
  footer intact.

## 2026-12-15 — launch: live on OpenBot, fixed the browser-only crash

- Published `dist-static/` via `openbot.publish_site` (spaFallback), then
  `replace_site` after the fixes below, on the
  OpenBot static site URL. The deployment
  expires 2027-01-14, 30-day clock restarts on every replace.
- First browser loads showed a "500 Internal Error" page while curl/fetch got
  the real index.html. Long suspect list (HTTP/3, ECH, quic flags, proxies,
  DNS) was all red herrings — a CDP network capture proved the document was
  200 and the app booted, then crashed client-side.
- Root cause: Kit's runtime preloads route CSS from `../assets/0.HASH.css`
  (relative to `/app.js` → `/assets/…`). make-publish only copied the CSS to
  `/app.css`; the host's SPA fallback answered the missing path with
  index.html (text/html) → stylesheet refused → uncaught "Unable to preload
  CSS" → Kit's default 500 error page. Fix: make-publish now also copies
  `build/_app/immutable/assets/*` to `dist-static/assets/`.
- Also: Vite's preload dep arrays (`../chunks/*`, `./payload*`, `../nodes/*`)
  fired ~15 doomed modulepreload requests per load (the modules themselves are
  inlined by esbuild). make-publish now rewrites those dep URLs to `/app.js`,
  which the browser dedupes against the already-loaded bundle.
- Verified with real Chrome over CDP: 7/7 desktop interaction steps (home,
  client-side nav, spells search "fireball", monster deep link, d20 advantage
  roll, characters, builder) and 4/4 pages at emulated 390x844 mobile with no
  horizontal overflow. Zero console errors apart from the expected
  `worker-src 'none'` CSP notice — the host blocks service workers, so the
  offline SW never activates there; the app degrades gracefully (and the sync
  UI stays hidden since there's no sync server on a static host).
- Group asked for creating custom monsters/NPCs/items: logged as the top v2
  item in PLAN.md (per-device storage + export/import until sync returns).

## 2026-12-15 — hosting pivot: Cloudflare → OpenBot static hosting

Hosting moved from Cloudflare to OpenBot static sites.
That removed the one blocker (no Cloudflare sign-in available) and changed the
shape of the app:

- Hosting is static-only with hard caps: **20 files, 2 MB total, 1 MB per
  file**, `index.html` required, 30-day expiry (replace keeps the URL).
  `publish_site` supports `spaFallback: true`, so clean URLs work.
- Adapter swapped: `@sveltejs/adapter-cloudflare` → `@sveltejs/adapter-static`
  (`fallback: 'index.html'`). Root layout already had `ssr = false` /
  `prerender = false`, so the app is a pure SPA.
- Sync API (`src/routes/api/*`, `src/lib/server/auth.ts`) can't run on static
  hosting and imports `cloudflare:workers`: moved to `dormant/` with a README
  explaining how to revive it. Client `sync.ts` degrades cleanly (health probe
  fails → sync UI hides; everything stays local-first).
- Data repackaged for the caps: raw SRD JSON now lives in `data-src/` (was
  `static/data/`); `scripts/build-data.mjs` strips unused fields
  (`document__*`, `url`, `archetypes`, `table`) and gzips everything into one
  `static/data-bundle.json` — **1.5 MB → 290 KB**. The app decompresses it
  with the native `DecompressionStream`.
- `scripts/make-publish.mjs` assembles `dist-static/`: bundles the whole
  SvelteKit client graph into one `/app.js` (esbuild), one `/app.css`, rewrites
  `index.html` to boot from those, copies sw/manifest/icons/data/version.json.
  Result: **12 files, 614 KB** — verified against the caps by the script
  itself. `scripts/serve-static.mjs` serves it locally with SPA fallback.
- Service worker rewritten: cache key now derives from `/_app/version.json`,
  so every deploy starts a fresh cache and old ones are cleaned on activate
  (a stale cache from an earlier build served a blank shell during local
  testing — this makes that impossible).
- `cf`/`@sveltejs/adapter-cloudflare` dropped from package.json; CI simplified
  to check/test/build (publishing is an agent-side action, not CI).
- Local smoke test on `dist-static` (fresh browser tabs): home + verbatim
  attribution footer, compendium tabs/search (fireball → Fireball spell),
  monster stat block (Aboleth: CR 10, AC 17, ability mods +5/-1/+2/+4/+2/+4),
  deep link `/compendium/monsters/aboleth` via SPA fallback, character build
  (Fighter/Human, ASI hints, max HP 10, prof +2) → save → sheet, dice
  `d20 adv` → "rolled [12, 14] → kept 14" + history table, sync UI correctly
  showing "not configured on this deployment". 32/32 tests, svelte-check
  0/0, build green.

## 2026-12-15 — v1 build session (Campaign Forge agent)

**Done**

- Verified SRD licensing at the official source (dndbeyond.com/srd): SRD 5.2.1
  (2025-05-01) and SRD 5.1 CC edition are both CC-BY-4.0, irrevocable,
  attribution required, and the SRD forbids extra WotC attribution beyond the
  verbatim statement. Extracted both statements from the official PDFs.
- Created private GitHub repo `campaign-forge`.
- Installed Node v26.14.0 to `~/.local/node` (brew had broken /opt/homebrew
  permissions; avoided sudo entirely).
- Scaffolded SvelteKit 3.5.3 + Svelte 5.57 + Vite 8 + TypeScript 6 via `sv create`
  (minimal, ts). Hit and fixed the Kit 3 migration gotchas:
  - `svelte.config.js` is gone; config lives in the `sveltekit()` plugin in
    `vite.config.ts`.
  - `$lib` → `#lib` (package.json subpath imports) **with explicit file
    extensions** on every import.
  - `$app/environment` → `$app/env`.
  - `json()` helper deprecated → `Response.json()`.
  - ambient `declare module` must live in a non-module `.d.ts`
    (`src/ambient.d.ts`).
  - `<table>` needs explicit `<tbody>`; `<label>` must wrap its control (a11y).
- Cloudflare side: `@sveltejs/adapter-cloudflare` v10 + `cf` CLI v1.1 +
  `cloudflare.config.ts` (worker `campaign-forge`, D1 binding `campaign-forge-db`,
  `INVITE_CODE` secret). wrangler removed (replaced by cf). Build emits the
  Cloudflare Build Output tree at `.cloudflare/output/v1`.
- SRD data pipeline (`scripts/fetch-srd.mjs`): Open5e API, `wotc-srd` document,
  follows the API's own `next` pagination URL (offset param is ignored — this
  caused an infinite-loop hang the first time), 30s timeout + 3 retries per
  request. Bundled: 322 monsters, 319 spells, 12 classes, 9 species, 1
  background, 1 feat, 37 weapons, 18 armor, 237 magic items, 15 conditions.
  Each file carries the licence meta + verbatim attribution.
- App: compendium (10 categories, client-side search with name/text scoring),
  entry detail pages (monster stat blocks with computed ability mods, spell
  pages, generic fields), character builder (classes/species from SRD data,
  standard array + 4d6 drop lowest + manual scores, ASI hints, HP mode toggle),
  character sheets (abilities, combat, saves, notes, edit/delete), dice roller
  (notation parser, advantage/disadvantage, quick rolls, 100-entry history),
  PWA (manifest, hand-rolled service worker, generated d20 icons).
- Character calcs follow the SRD: prof bonus 2 + floor((lv-1)/4); HP level 1 =
  max die + CON; later levels use the SRD's own stated averages parsed from the
  class records ("1d10 (or 6)"), fallback floor(sides/2)+1, max-rolls option.
- Sync API: `/api/{health,characters,characters/[id],history}` on D1, gated by
  `X-Invite-Code` vs `INVITE_CODE` secret, fails closed (503) when unset.
  Local-first stores in localStorage; refresh-based push/pull merge by
  `updatedAt`.
- Tests: 32 unit tests (dice parsing/rolling/advantage, 4d6 drop lowest, ability
  mods, prof bonus, HP modes, SRD class record mapping, SRD average parsing).
  `npm test` green, `npm run check` 0 errors / 0 warnings, `npm run build` green.
- CI: `.github/workflows/ci.yml` — check + test + build on push/PR; deploy job on
  `main` gated by `CLOUDFLARE_API_TOKEN` secret presence.
- Icons generated with Pillow (`scripts/make_icons.py`): d20 hexagon tiles at
  192/512/maskable/180px.

**Decisions**

- v1 compendium uses **SRD 5.1** structured data (Open5e): no structured SRD
  5.2 data exists (WotC publishes 5.2 as PDF only). Same CC-BY-4.0 licence,
  labelled accurately in-app.
- Invite-only sync via shared group code for v1; per-user accounts are v2.
- Spell slot tables deferred (avoid transcribing big tables by hand into v1).
- Domain: workers.dev subdomain default; final domain left open.

**Pending / blocked**

- Cloudflare sign-in needed for: `cf d1 create`, `cf secret put INVITE_CODE`,
  `cf deploy`. Not done yet: needs a Cloudflare sign-in or an API token.
- Live smoke test (mobile + desktop viewports) after deploy.
