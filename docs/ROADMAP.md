# Roadmap

## Completed and merged

- Phase 0: Vite + TypeScript scaffold, lockfile and reproducible CI.
- Phase 1: core model/geodetic/validation tests, bounded RTZP extraction and
  route-map gap handling. Merged to `main` in PR #1.

## Phase 2 — conversion correctness

- RTZ parser/writer corrections are in draft PR #2.
- Remaining: validate against the IEC v1.2 normative dataset and confirm
  default-waypoint, schedule and schema edge cases.
- Full XSD validation, multiple schedules, ETD/windows, optional RouteInfo/Leg
  attributes and manufacturer extensions are not yet retained. Do not claim
  lossless or fully XSD-conformant RTZ round trips.

## Phase 3 — manufacturer compatibility

- Furuno CSV/TXT and JRC CSV layouts remain UNVERIFIED.
- Real, representative exports from the relevant Furuno and JRC ECDIS models
  are required before confirming headers, field meanings, coordinate notation,
  row conventions or writer compatibility.
- Generic CSV quoting/parser hardening can be improved independently, but it
  does not establish manufacturer compatibility.

## Phase 4 — frontend reliability

- Existing UI and worker remain plain TypeScript + MapLibre + Web Worker.
- Map lifecycle, route refresh/refit, clearing invalid results and stale
  download prevention are in draft PR #3.
- Browser verification remains required at 360 px and desktop widths.

## Phase 5 — release verification

- Verify no route-file upload in the Network tab, offline PWA behaviour, CSP
  console, and static-asset routing.
- Cloudflare Workers Builds preview command currently fails with the pinned
  Wrangler 3.x toolchain. Current Cloudflare Worker Previews require Wrangler
  4.135.0 or later; the dependency/lockfile update and preview configuration
  must be reviewed before enabling previews.
- Production deployment and custom-domain changes remain user-controlled.

## Deferred ideas

- Turn-radius feasibility checks.
- Multi-file batch conversion.
