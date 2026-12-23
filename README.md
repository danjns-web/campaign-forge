# Campaign Forge

D&D 5e table toolkit for any group: SRD compendium, character sheets with
auto-calcs (skills, spell slots, equipment) and sheet-side dice rolling
(Normal/Advantage/Disadvantage), a full dice roller, homebrew content
(monsters/NPCs/items), campaigns with journal + initiative tracker, an original
battle table (`/vtt`) with saved 8×8 maps, tokens, fog, undo/redo, token HP and
SRD condition labels plus optional local backgrounds, and full local backup /
restore (`/backup`) to one versioned JSON file. Free to use, hosted as a static
site on OpenBot.

**Local-first, online-only:** every record stays in this browser's
`localStorage`; nothing is uploaded. OpenBot's static host blocks service
workers, so there is no offline cache or installable PWA. Cross-device sync
remains dormant until a backend/account model is chosen.

Content: [System Reference Document 5.1](https://dnd.wizards.com/resources/systems-reference-document)
(CC-BY-4.0, Wizards of the Coast) — attribution in the app footer. No copyrighted
rulebook content, ever.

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
| `npm run build` | production build → `build/` |
| `npm run make-publish` | assemble `dist-static/` for hosting, verify caps |
| `node scripts/serve-static.mjs` | serve `dist-static/` locally with SPA fallback (:4174) |
| `npm test` | unit tests (dice, character, class tables, custom, combat, VTT, backup) |
| `npm run check` | typecheck (svelte-check) |
| `npm run test:e2e` | build + assemble `dist-static/` + Playwright smoke tests |
| `npm run test:e2e:install` | download Playwright Chromium for local e2e runs |
| `npm run fetch-srd` | refresh `data-src/` from the Open5e SRD API |

## Layout

- `src/lib/core/` — pure logic: dice engine, character calculations, class slot
  tables, combat tracker maths, homebrew validation, SRD search, VTT
  grid/token/fog/HP/condition/history logic, backup format + merge rules
- `src/lib/stores/` — localStorage-backed runes stores (characters, history,
  settings, custom content, campaigns, battle maps) and the backup orchestrator
- `src/lib/components/` — Icon (inline SVG set), Statblock, BattleMapView, shared UI
- `src/routes/` — pages (compendium, characters, dice, homebrew, campaigns, VTT,
  backup), client-only SPA
- `e2e/` — Playwright smoke tests run against the assembled static bundle
- `data-src/` — raw SRD JSON (Open5e API, `wotc-srd` document)
- `scripts/` — fetch-srd, build-data (gzipped bundle), make-publish, serve-static
- `ui-audit/` — before/after redesign screenshots (desktop + mobile)
- `migrations/` + `dormant/` — archived Workers/D1 sync backend (see
  `dormant/README.md`; the app is local-first on static hosting)
- `PLAN.md` — scope, decisions, architecture

## Publish

Static hosting caps: 20 files / 2 MB total / 1 MB per file. The current
`dist-static/` bundle is **5 files / 829,198 bytes (~810 KB)** (all route CSS
is concatenated into one `/app.css` by make-publish; the unused PWA icon PNGs
were removed in the v5.1 tidy-up). Publish via the OpenBot
`publish_site` tool with `spaFallback: true` (agent-side, with the maintainer's go-ahead);
sites expire after 30 days and `replace_site` keeps the URL. The v5 deployment
uses the existing URL and expires **2027-01-19**.
