# Kagi

Kagi Search and Extract through the official Kagi APIs, for Pi Roam's agents. The API key is kept in Pi's vault, never
in a thing's state, a prompt, a transcript or a worker; the server makes each request.

## What it adds

- **The Kagi kind** (`kagi.kagi`, "Kagi"): one configuration thing seeded at Global. Read shows its tool switches and
  whether a key is saved; Edit switches the agent tools (people at Editor, agents at Admin); Configure (people at
  Editor) saves or removes the API key.
- **The agent tools**, behind code mode in the namespace `kagi__kagi`:
  - `kagi__kagi__search` (`query`, optional `limit` 1–50, default 10) — Kagi Search, from `search`.
  - `kagi__kagi__extract` (`urls`, 1–10 HTTPS URLs; optional `timeout` 0.5–10 s) — Kagi Extract as markdown.
  - `kagi__kagi__make`, `kagi__kagi__config`, `kagi__kagi__switch` — make an override in a place, read the switches and
    flip one, under `manage`.
- **A place's override**: make one in a place's Settings ("Kagi") and its switches and key apply there; the nearest one
  decides the tools.

## Saving the key

Open Global → Kagi → Settings, paste a Kagi API key (from https://kagi.com/api/keys) and choose **Save key**. The server
stores it in Pi's active vault; the page and the agents only read whether one is saved. **Remove key** drops it. The
key is never shown again.

`kagi_extract` may incur additional Kagi API charges; the tools tell the agent to use it only when full page content is
needed.

## Files

- `contract.ts` — the kind, its ticks, schemas and messages
- `kagi-api.ts` — the official Search and Extract API calls (plain `fetch`)
- `server.ts` — the server facet: secrets, switches, methods
- `store.ts` — the Secrets token table and `keySet` query
- `worker.ts`, `tools.ts` — the agents' tools
- `web.tsx`, `kagi-key-settings.tsx` — the Settings face
- `test/` — the server tests (`kindServer`, a fake vault) and the page test of the Settings part (stand-ins)

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

Node 26.15.1 or newer. `npm run check` runs TypeScript, Biome and `pi-roam plugin check .`; `npm test` and
`npm run test:page` need no running Pi.
