# Campaign Forge — PLAN

D&D 5e web app for a home D&D group: build, host and iterate. SRD content only, plus the
group's own homebrew. Free tiers only.

## v1 (this build)

- **Compendium**: browse + search SRD content (monsters, spells, classes, species,
  backgrounds, feats, weapons, armor, magic items, conditions).
- **Character builder + sheets**: class/species/level, ability scores (standard array,
  4d6 drop lowest, or manual), auto-calculated modifiers, proficiency bonus, hit
  points, saving throw proficiencies, spellcasting ability, initiative, passive
  perception. Edit + delete.
- **Dice roller**: notation (`2d6+3`, `d100`…), advantage/disadvantage on d20,
  modifier support, per-device history.
- **Storage**: local-first (localStorage) on this device. Online-only on OpenBot
  static hosting (the host's CSP blocks service workers); cross-device sync is
  dormant (see below).
- **PWA**: removed in v5. The original offline shell and manifest never activated
  on OpenBot, so the app no longer ships or registers them.

## v2 (shipped 2026-12-15)

- **Custom content creation** ✅: monsters, NPCs and magic items with an editor
  (`/homebrew`), validation, and JSON export/import. Custom entries merge into
  the compendium (Monsters + Magic Items tabs) with a "homebrew" badge; SRD
  content stays read-only. Stored per-device (localStorage) until the sync
  backend returns.
- **Campaigns + journal + combat tracker** ✅: `/campaigns` groups characters
  (party checkboxes), journal notes, and encounters. The combat tracker
  (`/campaigns/[id]/combat/[eid]`) does initiative (stable sort, ties keep
  insertion order — SRD leaves ties to the DM), round/turn nav, initiative
  rolls, HP tracking, condition chips. Per-device storage, no invites yet.
- **Spell slots + skills + equipment on sheets** ✅: spell slot tracking parsed
  from the SRD class table (Warlock pact magic reuses slot level 1), skill
  proficiency picking from the class's `prof_skills` choice text, carried
  equipment list. Old drafts backfill cleanly via `normalizeDraft`.
- **UI redesign** ✅: "candlelit tavern" design system, inline SVG icon set
  (no emoji), parchment statblocks, mobile bottom tab bar. Audited with
  before/after screenshots at desktop + mobile (`ui-audit/`).

## v3 (validated + deployed 2026-12-20)

- **Sheet-side rolling** ✅: manual d20 plus ability, saving-throw, skill and
  initiative roll buttons on the character sheet, with Normal/Advantage/
  Disadvantage modes and recent local history. Rolls stay on the sheet.
- **Full control audit** ✅: fixed reactive-store edit loading and character-list
  URLs; verified compendium, dice, character, campaign/journal, homebrew and
  combat controls, including homebrew combatants and item detail Edit/Delete.
- **Responsive + accessibility** ✅: 44px touch targets, a single-row phone roll
  mode picker, a visible phone compendium category grid, named icon controls and
  toggle states. Desktop + phone reviews found no page overflow.
- **Release validation** ✅: 88/88 tests, svelte-check 0 errors / 0 warnings,
  production build and CI green. `dist-static` is 12 files / 776,966 bytes;
  the existing OpenBot URL was replaced and live-verified at desktop + mobile.

## v4 (validated + deployed 2026-12-20)

- **Battle table / VTT** ✅: `/vtt` provides an original 8×8 grid, multiple saved
  maps, and tokens from party characters, SRD monsters, homebrew creatures/NPCs,
  or manual entries. Tokens support click-to-move, arrow-button movement, and
  removal; fog supports painting, individual reveal, reveal-all, and a player-view
  preview. Maps are stored per device under `campaign-forge:vtt-maps`.
- **Campaign-linked maps** ✅: campaign pages link to `/vtt?campaign={id}`, which
  filters maps and party tokens to that campaign. Standalone maps remain available
  from the main Table page.
- **Responsive + accessibility** ✅: the phone tab bar wraps to two readable rows;
  grid cells retain 44×44 touch targets and scroll inside their card on narrow
  screens. Desktop (1440×900) and phone (390×844) checks found no page overflow.
- **Release validation** ✅: 96/96 tests, svelte-check 0 errors / 0 warnings,
  production build and CI green (run `50628664885`). `dist-static` is 12 files /
  806,982 bytes; the existing OpenBot URL was replaced with `spaFallback: true`
  and live-verified at desktop + mobile, including VTT interactions and dice.

## v5 (shipped 2026-12-20)

The order protects existing data first, fixes misleading behaviour second, then
adds convenience and automation. Cross-device sync stays gated on a backend
decision.

| Order | Work | Size | Status |
| --- | --- | --- | --- |
| 1 | Full backup and restore | Small | ✅ shipped |
| 2 | Make offline claims match reality | Small | ✅ quick option shipped (no host change) |
| 3 | Battle-table quality-of-life | Medium | ✅ shipped |
| 4 | Automated browser smoke tests | Medium | ✅ shipped |
| 5 | Cross-device sync and live play | Large | Gated: needs a backend choice and free-tier limits |

### 1. Full backup and restore

- Added one JSON export for all local stores: characters, campaigns, homebrew,
  dice history, settings and battle maps. Format `campaign-forge-backup`,
  version `1`, with `exportedAt`, `appVersion` and `data`.
- The whole file is validated (including token HP/conditions, map backgrounds,
  draft fields, combatants and homebrew kinds) before changing anything; a
  preview shows counts, then offers merge or replace.
- Merge adds missing records, keeps the newer `updatedAt` per matching id (local
  wins ties), unions dice history by fingerprint up to 100 entries, and keeps the
  local invite code unless empty. Replace confirms, downloads a safety copy,
  then replaces every store. Storage failures are reported and rolled back.
- Acceptance met: round trip preserves every record; corrupt, partial or
  unknown-version files are rejected without touching current data; unit tests
  cover serialisation, validation, strict map/character checks and merge.

### 2. Make offline claims match reality

- OpenBot's host blocks service workers, so the live site could not provide the
  offline cache promised by earlier README and PWA copy.
- Shipped the quick option with no hosting change: removed the service-worker
  registration, manifest and offline claims; the app is described as local-first
  but online-only everywhere. The old `static/sw.js` and
  `static/manifest.webmanifest` were deleted.
- Acceptance met: README, PLAN, page copy and actual behaviour agree.

### 3. Battle-table quality-of-life

- Added in-memory undo/redo for token, fog, HP, condition and background edits
  (40 steps per map, reset on reload), with buttons and Ctrl/Cmd+Z shortcuts.
- Added keyboard movement, delete and clear focus states for grid cells; pointer
  selection/movement, arrow buttons and delete-on-focused-token still work.
- Added editable table-side token HP and SRD 5.1 condition labels (shown in grid
  accessible names, token list and markers) without automating rules.
- Added optional user-supplied PNG/JPEG/WebP backgrounds, resized to 1200 px and
  compressed under 900,000 data-URL characters in `localStorage`. No third-party
  art is bundled; uploaders must own or license their images. v4 maps load with
  empty HP/conditions/background.
- Acceptance met: usable at 390 px and 1440 px, keyboard-only operation works,
  and undo/redo has unit + browser regression tests.

### 4. Automated browser smoke tests

- Added Playwright (`@playwright/test`) with four smoke tests: home + attribution
  + compendium search, character creation + dice roll, campaign-linked VTT
  (tokens, keyboard, HP/conditions, undo/redo, fog/player view, background,
  reload) and full backup export/invalid import/merge/replace.
- CI now installs Chromium and runs the suite against `dist-static/` served with
  SPA fallback, not against the dev server.
- Acceptance met: passes reliably in CI; a deliberately broken HP-binding flow
  was caught while adding the suite (numeric input binding bug fixed).

### 5. Cross-device sync and live play

- Not started: kept the per-device app. Needs an explicit choice of backend
  and account model.
- If approved, revive the dormant Workers + D1 code, add authentication and a
  conflict policy, then invite the group. The existing invite-code gate is not a
  substitute for real accounts.
- If declined, keep local-only storage and make the limitation explicit in the
  app and docs.
- Acceptance: two devices can share characters and campaigns, conflicts are
  predictable, access is controlled, and the backend has tests and a rollback
  path.

Every shipped phase still needs `npm test`, `npm run check`, `npm run build`, a
green CI run, a static-bundle cap check and desktop/mobile live verification.

## v5.1 tidy-up (shipped 2026-12-21)

A review-only sweep came first, then the approved cleanup:

- **Storage failures are visible**: characters, campaigns, homebrew and dice
  history now roll back and report a clear error when localStorage is full or
  blocked, with a global banner and a backup link. No more silent saves.
- **Dormant sync probe removed**: the Characters page no longer fetches
  `/api/health` or shows a Group sync card; `cloudflare.config.ts` is gone.
  The dormant Workers + D1 code stays under `dormant/` until a backend is chosen.
- **Dead code and assets removed**: unused `searchEntries`, `allCharacters`,
  `setInviteCode`, the PWA icon PNGs and `scripts/make_icons.py`. Compendium,
  combat and VTT monster search now share one tested `searchItems` helper.
- **Repo hygiene**: GitHub description refreshed to match the local-first
  static app. Bundle is 5 files / 829,198 bytes.

Held for later: dependency updates (svelte/vite), UI polish and
accessibility input-label fixes.

Still dormant / later:

- Cross-device sync: the Workers + D1 backend is written and archived under
  `dormant/` (API routes, auth, schema). The root `cloudflare.config.ts` was
  removed in v5.1; restore it from git history if a backend returns. Revive it
  if the group outgrows per-device storage, or port it to whatever backend
  hosting exists by then. Re-enabling = move `dormant/api-routes` back to
  `src/routes/api`, `dormant/server-lib` back to `src/lib/server`, swap the
  adapter, deploy the Worker.
- Invites/roles, live sync (websockets / Durable Objects) — need that backend.
- Per-user accounts if the group outgrows the shared invite code.

## v6 (deployed 2026-12-28)

- **Cloudflare Workers + D1 backend revived**: restored `src/routes/api` and `src/lib/server`, switched to `@sveltejs/adapter-cloudflare`, created D1 database `campaign-forge-db` and applied `migrations/0001_init.sql`.
- **Cloudflare sign-in**: browser OAuth with narrowed scopes (`account:read`, `d1:write`, `workers:write`, `workers_scripts:write`); no API token used.
- **Invite code set securely**: `INVITE_CODE` saved through the OpenBot secure form and set on Cloudflare; sync is enabled. Live URL: `https://campaign-forge.danjns.workers.dev`.
- **Validation**: 115/115 unit tests, svelte-check 0 errors / 0 warnings, production build green; live app, `/api/health` (`syncConfigured: true`) and Group sync UI verified.

## Playable sheet and open-source cleanup (deployed 2026-12-28)

- **Sheet fixes**: maximum HP now adds the Constitution modifier at every level,
  and Passive Perception includes Perception proficiency.
- **Playable sheet**: current and temporary HP, death saves, hit dice, short and
  long rests, weapon attacks from the SRD table, spells with slots,
  concentration and rituals, SRD class features and the 12 SRD subclasses, and
  guided level-up. Older saved characters still load.
- **SRD only**: removed 95 non-SRD subclasses and one non-SRD subrace from
  `data-src/`, and the subclass labels on spell records. `npm test` fails if a
  non-SRD record returns.
- **Licence**: code is MIT. SRD 5.1 text stays CC-BY-4.0.
- **CI**: Playwright now runs against the Cloudflare build. The old static
  packaging scripts are gone.

## v7: live battle table with video (map and rooms deployed 2026-12-28)

Status: larger map controls and live DM/player rooms are implemented and deployed.
Cloudflare Realtime is configured and the app and Worker bindings are deployed.
A Worker fetch-binding defect was fixed and deployed; Realtime now answers publish
requests. Full media negotiation, the two-device live-room trial and a real iPad
camera/microphone test remain to be done.

Goal: one link for the whole session: map, tokens, sheets, dice and faces, with no
separate Owlbear Rodeo, Teams, Zoom or Discord.

### Hosting

- **Pages: OpenBot hosting** (Dan's request, reading "grok bot" as OpenBot). It is
  static only: 20 files / 2 MB, renewed every 30 days. Its only CSP rule is
  `worker-src 'none'`, so pages may call another host. Keep the static packaging.
- **Live service: a separate Cloudflare Worker** for sync, rooms and call set-up.
  SvelteKit's Cloudflare adapter does not support Durable Objects, so rooms need
  their own Worker anyway. It must allow only the app's own origins.
- **Images: SQLite inside each room's Durable Object** (rows up to 8 MB, 5 GB total on
  the free plan). R2 is avoided because it needs a checkout.

### Phases

| # | Phase | Done when |
| --- | --- | --- |
| 1 | **Proper map**: any grid size, pan, pinch zoom, drag, token sizes and art, map images with grid alignment, ruler, drawing, area shapes, brush and polygon fog | A 40x30 map is smooth on a real iPad; old 8x8 maps open unchanged; keyboard use still works |
| 2 | **Live rooms**: join link, DM approval, DM and player roles, token ownership, pointers, reconnect, shared undo rules | Two devices see a move in under half a second; the server never sends hidden tokens to players; a dropped iPad rejoins cleanly |
| 3 | **Video and voice**: camera strip beside the map, mute, camera off, device picker, speaker highlight, audio-only fallback | Five people hold a call for a full session with the map in use |
| 4 | **D&D link-up**: sheet HP and conditions on tokens, shared initiative, shared dice log with hidden DM rolls | Damage on a sheet shows on the token for everyone |
| 5 | **Line of sight**: walls, doors, light and darkvision | Players see only what their tokens can see, enforced by the server |

Left out on purpose: hex and isometric grids, animated maps, third-party extensions,
automatic wall detection, call recording.

### Video design

- Use Cloudflare Realtime's SFU (a relay: each device uploads once). Direct
  device-to-device calls strain home uploads and iPads from about 4 to 6 people.
- Free allowance: 1,000 GB a month, then $0.05/GB. Estimate: 5 people at about
  1 Mbps per stream is about 9 GB an hour, or 36 GB for a 4-hour session.
- Lower quality for small tiles, pause hidden video, and stop new calls well before
  the allowance. Call keys stay on the Worker, never in the page.
- Unverified: whether switching Realtime on asks for a payment card. If it does, stop
  and ask Dan.

### Risks

- iPad Safari may pause camera and sound when the app is in the background or locked.
  Test on real devices before relying on it for a session.
- The shared invite code cannot tell DM from player, so rooms need their own DM key.
- Owlbear's app code is not reusable here: 1.0 is non-profit use only and its official
  extensions are mostly GPL-3.0. Build from scratch; copy no code or art.

Sources (2026-12-28): Cloudflare docs for Durable Objects pricing and limits, R2 get
started, Realtime pricing; SvelteKit adapter-cloudflare docs; owlbear.rodeo/pricing
(through search; the site blocks automated reads); github.com/owlbear-rodeo.

## Key decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Hosting | **Cloudflare Workers + D1** (`campaign-forge.danjns.workers.dev`) | Dan asked to revive the sync backend without an API token; browser OAuth with narrowed scopes. Sync stays off until `INVITE_CODE` is set. |
| Data packaging | All SRD content in ONE `data-bundle.json`: fields the app never shows are stripped, JSON gzipped + base64 | 1.5 MB of raw SRD → ~380 KB on the wire; decompressed in-browser with the native `DecompressionStream` (all browsers since 2023). Keeps the site far inside the caps. |
| SRD data | SRD **5.1** records via the Open5e API (`wotc-srd` document), raw copies in `data-src/` | WotC publishes SRD 5.2/5.2.1 as PDF only; no structured 5.2 data exists yet. 5.1 CC edition is the same irrevocable CC-BY-4.0 licence, and matches the 5e ruleset most tables play. Upgrade path: swap in 5.2 data when a structured source appears. |
| Attribution | Verbatim SRD 5.1 statement in the app footer | Required by the SRD legal text; it also forbids any *other* attribution to WotC. |
| Stack | TypeScript, SvelteKit 3, Svelte 5 runes, client-only SPA (`ssr = false`) | Free to run. Static hosting means the app is a pure SPA; `scripts/make-publish.mjs` bundles the client graph to one `/app.js` with esbuild and assembles `dist-static/`. |
| Offline / PWA | Online-only on OpenBot; local-first storage, no service worker or manifest | OpenBot's CSP blocks service workers, so the old offline shell never activated. v5 removed the claims and files; moving to an SW-capable host is a later option. |
| Backup format | `campaign-forge-backup` v1 JSON; strict whole-file validation; merge (newer `updatedAt`, local wins ties, no deletes) or replace after a safety-copy download | One portable file for every local store without a backend; merge is non-destructive and replace is recoverable. |
| Browser smoke tests | Playwright Chromium against `dist-static/` served with SPA fallback, in CI | Exercises the actual published artifact, including deep links and browser storage flows, rather than only unit tests or the dev server. |
| Sync auth (dormant) | Single group invite code via `X-Invite-Code` vs a `INVITE_CODE` secret; endpoints fail closed | Written for the archived Workers backend; real accounts are a future question regardless. |
| HP maths | Level 1 = max die; later levels use the SRD's stated average per level (parsed from the class record, e.g. "1d10 (or 6)"), with a max-rolls option | Uses SRD numbers, not invented ones; UI labels average as a convenience. |
| Ability scores | Manual entry + standard array + 4d6 drop lowest; species ASI shown as a hint, not auto-applied | Keeps base vs. modified scores unambiguous in v1. |

## Architecture

```mermaid
flowchart LR
  subgraph Browser [Browser / iPad / laptop]
    UI[SvelteKit SPA, client-only]
    LS[(localStorage: characters, dice history, campaigns, VTT maps, homebrew, settings)]
    BK[Backup JSON: local download / upload]
  end
  subgraph Host [OpenBot static hosting]
    IDX[index.html + /app.js + /app.css]
    DATA[(data-bundle.json: gzipped SRD)]
  end
  UI --> LS
  UI --> BK
  UI --> IDX
  UI --> DATA
```

- SRD data ships as `data-src/*.json` (raw, from `scripts/fetch-srd.mjs`) →
  `scripts/build-data.mjs` slims + gzips → `static/data-bundle.json`.
- Pure logic (dice engine, character calcs, VTT grid/token/fog operations) lives
  in `src/lib/core/` with unit tests; UI is thin. VTT maps use the original grid
  and metadata only—no external VTT code or map art.
- `scripts/make-publish.mjs` assembles `dist-static/` (≤ 20 files, ≤ 2 MB) and
  verifies the hosting caps before anything is published.

## Data + licence

- SRD 5.1 content, CC-BY-4.0, Wizards of the Coast. Attribution statement (verbatim)
  is rendered in the app footer and stored in the data bundle's `meta`.
- Never ingest copyrighted rulebooks/PDFs. SRD gaps stay gaps or become group
  homebrew (v2 feature). The VTT's grid, tokens, and fog are original; only SRD
  5.1 monster content is reused, with the required CC-BY-4.0 attribution.
- Licence verified at the official source (dndbeyond.com/srd, fetched 2026-12-15):
  SRD 5.2.1 published 2025-05-01, CC-BY-4.0, irrevocable; 5.1 CC edition carries the
  same licence.

## Commands

```bash
npm run dev           # local dev (builds the data bundle first)
npm run build         # production build -> build/
npm run make-publish  # assemble dist-static/ for hosting (verifies caps)
node scripts/serve-static.mjs  # serve dist-static locally with SPA fallback (:4174)
npm test              # vitest unit tests
npm run check         # svelte-check typecheck
npm run test:e2e      # build + make-publish + Playwright smoke tests
npm run test:e2e:install  # download Playwright Chromium once per machine
npm run fetch-srd     # refresh data-src/ from the Open5e API
```

Publishing (agent-side, needs the maintainer's explicit go-ahead):
`openbot.publish_site` with `sourcePath: dist-static`, `spaFallback: true`;
renew/replace with `openbot.replace_site` before the 30-day expiry.

## Done criteria (v1)

- [x] repo + CI (typecheck, tests, build)
- [x] compendium browse + search over SRD data
- [x] character builder/sheet with auto-calcs
- [x] dice roller with advantage/disadvantage + history + dice pool picker
- [x] tests passing, svelte-check clean
- [x] SRD attribution in footer (verbatim)
- [x] static build within hosting caps (13 files / 616 KB)
- [x] live on the OpenBot deploy URL
- [x] smoke-tested live at mobile + desktop viewports
- [x] domain: not needed — OpenBot hosts it (workers.dev/domain question moot)

## Done criteria (v2, 2026-12-15)

- [x] homebrew monsters/NPCs/items with editor, validation, export/import
- [x] campaigns + journal + combat tracker (initiative, HP, conditions)
- [x] spell slots, skill picks, equipment on character sheets
- [x] UI redesign ("candlelit tavern") + mobile tab bar, screenshot-audited
- [x] 86/86 tests, svelte-check 0 errors / 0 warnings
- [x] static build within hosting caps (12 files / 743 KB), deployed + live-verified

## Done criteria (v4, 2026-12-20)

- [x] original 8×8 battle maps with saved tokens and fog, plus player-view preview
- [x] party, SRD monster, homebrew, and manual token sources; campaign-linked maps
- [x] desktop + phone interaction and responsive audits (no page overflow)
- [x] 96/96 tests, svelte-check 0 errors / 0 warnings, production build + CI green
- [x] static build within hosting caps (12 files / 806,982 bytes), deployed + live-verified
