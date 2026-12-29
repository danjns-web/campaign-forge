# Campaign Forge

D&D 5e table toolkit for any group: SRD compendium, playable character sheets
(current and temporary HP, death saves, hit dice, short and long rests, weapon
attacks, spells with slots and concentration, SRD class features, subclasses and
level-up) with sheet-side dice rolling (Normal/Advantage/Disadvantage), a full
dice roller, homebrew content (monsters/NPCs/items), campaigns with journal +
initiative tracker, an original battle table (`/vtt`) with saved maps, adjustable
grid sizes, pan/zoom, tokens, fog, undo/redo, token HP and SRD condition labels
plus optional local backgrounds, live DM/player rooms (`/rooms`), and full local
backup / restore (`/backup`) to one versioned JSON file. Free to use at
<https://campaign-forge.danjns.workers.dev>, hosted on Cloudflare Workers.

**Your data stays in your browser:** every record is saved in this browser's
`localStorage`, and the app needs a connection to load (there is no offline cache
or installable PWA). Sync is optional and off until you enter your group's invite
code:

| Data | With the invite code |
| --- | --- |
| Characters | **Sync now** on the Characters page pulls the group's characters, then uploads yours. Saving the character form (new or edited) also uploads that character. |
| Dice rolls | Rolls made on the Dice page are uploaded to the group's history. The app does not download them to other devices yet. Rolls made on a character sheet are not uploaded. |
| Campaigns, homebrew, battle maps | Never sync. Use [Backup & restore](#backup--restore) to move them. |

The rules content comes only from the System Reference Document 5.1. See
[Licence](#licence).

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

`npm run dev`/`build` generate the data bundle first (predev/prebuild hooks).

## Battle table

Open **Table** or `/vtt` to create and select saved maps. Add party characters,
SRD monsters, homebrew creatures/NPCs, or manual tokens; tokens appear on the
centre square when free, else the first free square. Select a token and click an
empty square to move it, or use the arrow buttons. Focus any grid square and use
the arrow keys to move its token (or the selected token); Delete/Backspace
removes the focused token. Undo/Redo cover token, fog, HP, condition and
background edits (40 steps per map, kept in memory only; a reload starts a fresh
stack). Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z also work outside form fields.

Use Fog or Reveal to edit hidden squares, Reveal all fog to clear them, and
Player view to preview what is hidden (fogged squares and tokens on them are
hidden and grid editing is disabled). Select a token to set optional table-side
HP (current/max), clear it, and toggle SRD 5.1 condition labels; labels show in
the grid's accessible name, token list and markers, without automating rules.

Maps can use an optional background image you supply: PNG, JPEG or WebP up to
12 MB, resized to fit a 1200 px long edge and compressed in the browser to a
data URL under 900,000 characters. It is stored only in this browser, can be
removed at any time, and is never bundled with the app. Use art you own or have
permission to use. Maps, tokens, fog, HP/conditions and backgrounds are saved in
`localStorage` under `campaign-forge:vtt-maps`; if storage is full or blocked,
the table reports it clearly. Maps saved by v4 load cleanly with empty HP,
conditions and background.

Campaign detail pages link to `/vtt?campaign={id}`; that view filters maps and
party tokens to the campaign. The VTT uses an original grid and does not copy
external map art or VTT code. SRD content remains subject to the attribution
above.

## Live rooms

Open **Rooms** (`/rooms`) to host a room as DM or join with a link. The DM approves
players, assigns tokens, loads a saved map and paints fog. Players can move only
assigned tokens and receive a fog-safe board; hidden token IDs are not included in
player assignment data. Rooms use a separate Cloudflare Worker,
`campaign-forge-rooms`, with SQLite-backed Durable Objects.

Audio and video calling is **configured through Cloudflare Realtime**. The app and
Worker secrets are deployed, but a real two-device call and physical iPad
camera/microphone test are still needed. Usage beyond the included allowance may
be billed; see `live/calls/README.md`.

## Backup & restore

Open **Backup & restore** (`/backup`, also linked in the footer and on the home
page). **Download backup** saves one file named
`campaign-forge-backup-YYYY-MM-DD.json` in the `campaign-forge-backup` format
(version `1`) with `exportedAt`, `appVersion` and `data`: characters, campaigns
(party, journal and encounters), homebrew, dice history, settings (local invite
code) and battle maps (tokens, HP, conditions, fog and backgrounds).

**Restore** validates the whole file before changing anything, then shows a
preview with record counts and two modes:

- **Merge** adds records with new ids and updates matching ids only when the
  backup's `updatedAt` is newer (local wins ties); nothing is deleted. Your local
  invite code is kept unless empty. Dice history is unioned by roll fingerprint
  and capped at 100 entries.
- **Replace** asks for confirmation, downloads a safety copy of the current data
  first, then replaces every store with the backup.

Corrupt, partial, wrong-format or unknown-version files are rejected with a
clear message and leave current data untouched. Storage-quota failures during
restore roll back the affected stores and are reported. Homebrew-only exports
from `/homebrew` are a different format and are imported on the Homebrew page.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | dev server (builds the data bundle first) |
| `npm run build` | production build for Cloudflare Workers → `.cloudflare/output/` |
| `npm run preview` | serve that build locally in the Workers runtime |
| `npm run check:srd` | fail if `data-src/` holds anything that is not SRD 5.1 |
| `npm test` | `check:srd`, then unit tests (dice, character, class tables, custom, combat, VTT, backup) |
| `npm run check` | typecheck (svelte-check) |
| `npm run test:e2e` | build + Playwright smoke tests |
| `npm run test:e2e:install` | download Playwright Chromium for local e2e runs |
| `npm run fetch-srd` | refresh `data-src/` from the Open5e API, keeping SRD 5.1 records only |

## Layout

- `src/lib/core/` — pure logic: dice engine, character calculations, class slot
  tables, combat tracker maths, homebrew validation, SRD search, VTT
  grid/token/fog/HP/condition/history logic, backup format + merge rules
- `src/lib/stores/` — localStorage-backed runes stores (characters, history,
  settings, custom content, campaigns, battle maps) and the backup orchestrator
- `src/lib/components/` — Icon (inline SVG set), Statblock, BattleMapView, shared UI
- `src/routes/` — pages (compendium, characters, dice, homebrew, campaigns, VTT,
  backup), rendered in the browser
- `src/routes/api/` + `src/lib/server/` — sync API on the Worker, gated by the
  invite code
- `cloudflare.config.ts` + `migrations/` — Worker config, D1 binding and schema
- `e2e/` — Playwright smoke tests run against the Cloudflare build
- `data-src/` — raw SRD JSON (Open5e API, `wotc-srd` document)
- `scripts/` — fetch-srd, srd-filter, check-srd, build-data (gzipped bundle)
- `ui-audit/` — before/after redesign screenshots (desktop + mobile)
- `PLAN.md` — scope, decisions, architecture

## Tests in CI

Playwright starts `vite preview`, which runs the built Worker in Cloudflare's
local runtime with a local D1 binding. It needs no Cloudflare account, credentials
or secrets. Without an `INVITE_CODE`, the sync API answers "not configured" and
everything else works.

## Deploy

The live app is a Cloudflare Worker with a D1 database, configured in
`cloudflare.config.ts`. Deploying is a manual step for the maintainer, after
signing in to Cloudflare:

```bash
npm run build
npx cf deploy --prebuilt
```

Use `--prebuilt`: without it, `cf` calls `vite build` directly, which skips the
step that generates the SRD data bundle.

The invite code is a Worker secret named `INVITE_CODE` and is never committed.
Character and dice sync is refused until it is set.

The separate live-rooms Worker is deployed from `live/rooms/` after installing
its local delegate:

```bash
cd live/rooms
npm install
npx cf deploy
```

Realtime app values are stored as the Worker secrets `REALTIME_APP_ID` and
`REALTIME_APP_SECRET`; see `live/calls/README.md`. The Worker fetch-binding fix is
deployed; real device media testing remains pending.

## Licence

**The code is MIT.** See [LICENSE](LICENSE). Copyright 2026 Dan Jones.

**The SRD 5.1 text is not MIT.** The rules content in `data-src/`, and in the data
bundle built from it, is licensed under
[CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode). If you reuse
it, keep this attribution:

> This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

The SRD text was retrieved through the [Open5e API](https://api.open5e.com),
which supplies it as JSON. Changes made here: records from other publishers are
removed, subclass labels that name subclasses outside the SRD are removed from
spell records, and unused fields are dropped from the bundle. The app footer shows the
same attribution.

Campaign Forge is an independent project. It is not affiliated with, endorsed by
or sponsored by Wizards of the Coast.
