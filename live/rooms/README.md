# Live rooms Worker

Separate Cloudflare Worker for Campaign Forge live rooms. One SQLite-backed Durable Object holds each room. The SvelteKit app cannot host Durable Objects.

## Config

- `cloudflare.config.ts` is the `cf` project config. `cf deploy --help` lists Durable Object code-update flags, so `cf` can deploy this Worker.
- `package.json` declares the local Wrangler delegate. Run `npm install` in this folder before using `cf` or Wrangler here.
- `wrangler.jsonc` is used for local Durable Object development with Wrangler.

Confirmed fields:

- `cf`: `worker.exports.Room = exports.durableObject({ storage: "sqlite" })` and `bindings.durableObject({ worker, exportName })`
- Wrangler: `durable_objects.bindings` plus `exports.Room` with `"type": "durable-object"` and `"storage": "sqlite"`

## Local run

From the repository root, with Node on `PATH`. No Cloudflare login is required.

```bash
cd live/rooms
npm install
npx wrangler dev --local --port 8788 --ip 127.0.0.1
```

The `/rooms` pages call `http://127.0.0.1:8788` when the app is opened on localhost or 127.0.0.1.

In another terminal:

```bash
npm run dev
```

Then open `/rooms`.

## Deploy

Verified with `npx cf deploy --help`. Do not deploy unless asked.

```bash
cd live/rooms
npm install
npx cf deploy
```

If a later `cf` version cannot read this folder, the Wrangler fallback, also verified with `--help`, is:

```bash
cd live/rooms
npx wrangler deploy
```

The page origin `https://campaign-forge.danjns.workers.dev` and localhost are the only browser origins this Worker accepts.

## Protocol

See `src/lib/rooms/protocol.ts`. Clients send `join`, `approve`, `reject`, `snapshot`, `move`, `pointer` and `assign`. The server replies with a fog-safe view for players.
