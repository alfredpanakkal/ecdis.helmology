# Roadmap

## Done (pushed to main, commit 41b21ce)

- Phase 0: scaffold (Vite + TypeScript + vitest, wrangler config)
- Phase 1: model, geodetic engine, validator + tests
- Phase 2: RTZ v1.0/1.2 parser + writer, RTZP container, round-trip tests
- Phase 3: Furuno/JRC parsers, GPX/KML/CSV/Furuno writers with dropped-field
  warnings
- Phase 4: Web Worker + typed Promise client with timeout
- Phase 5: plain-TS UI shell with MapLibre, warnings list, DMM table
- Phase 6: PWA config, CSP `_headers`, Cloudflare Workers static assets config

## Blockers (need the user)

1. **Run the toolchain**: `npm install`, `npx vitest run`, `npx tsc --noEmit`,
   `npm run build`. Tests were written and core logic verified in a sandbox,
   but vitest/tsc were never executed. Fix anything that surfaces.
2. **Real RTZ samples** (v1.0 and v1.2) to confirm the attribute names:
   `portsideXTD`, `starboardXTD`, `speedMin`, `speedMax`, `geometryType`,
   `radius`.
3. **Real Furuno and JRC sample files** from ships. Until then both layouts
   are labelled UNVERIFIED in code and UI.
4. **Map tile host**: OpenStreetMap tiles are the placeholder. Confirm the
   host (or switch to a nautical chart source) and keep it in sync with the
   CSP in `public/_headers`.

## Remaining work

- Verify vitest/tsc output and fix any failures.
- Confirm the worker bundling pattern
  (`new Worker(new URL(...), { type: 'module' })`) with the installed Vite
  version.
- Manual browser checks: convert a file, Network tab shows no file upload,
  phone width 360 px, offline load, CSP console check.
- DNS: confirm the helmology.com zone is on Cloudflare for the
  ecdis.helmology.com custom domain; otherwise use a workers.dev subdomain
  first.
- Deploy (user runs): `npx wrangler deploy`, attach domain, then online/offline
  verification. Rollback: `npx wrangler rollback`.
- Possible future phases: turn-radius feasibility check, RTZ schedule writing,
  multi-file batch conversion.
