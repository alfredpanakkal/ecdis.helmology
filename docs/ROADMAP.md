# Roadmap

## Completed and merged

- Phase 0–1: Vite/TypeScript baseline, lockfile, CI, core validation tests,
  bounded RTZP extraction and route-map gap handling. Merged in PR #1.

## Draft pull requests

- **PR #2 — RTZ conversion correctness:** XML/UTF-8/size validation, waypoint
  revision, incoming-leg semantics and route-level v1.2 schedule handling.
  Full XSD conformance and all optional metadata preservation remain open.
- **PR #3 — frontend reliability:** MapLibre lifecycle, route refresh/refit,
  invalid-result clearing and stale-download prevention. Browser/device checks
  remain manual.
- **PR #4 — writer data-loss warnings:** report fields actually lost by GPX,
  KML, generic CSV and the assumed Furuno writer; do not invent a default
  geometry in Furuno output.
- **PR #5 — delimited text parsing:** quoted CSV/TSV, escaped quotes, embedded
  newlines, strict UTF-8 and malformed-record rejection.
- **PR #8 — nautical map coordinates:** adapt Helm.Warning's DMM coordinate
  display and copy interaction to the existing MapLibre UI; no React/Leaflet
  dependencies are introduced.

## Phase 3 blocker — manufacturer compatibility

Furuno/JRC column layouts and device compatibility remain UNVERIFIED. Real
exports from the target ECDIS models are required to confirm header names,
coordinate notation, row conventions, field meanings and whether exported
files can be re-imported by the actual equipment. The generic CSV parser
improvements in PR #5 do not validate those assumptions.

## Phase 5 — Cloudflare release verification

- **PR #6 — Wrangler Worker Previews:** pin Wrangler 4.135.0, add the
  `previews` configuration block, verify the local CLI in CI and document
  Workers Builds commands.
- Dashboard configuration and a non-production Preview URL check remain
  manual after merge. No custom domain, production route or production
  deployment is changed by PR #6.
- Manual release checks remain: Network tab confirms no route-file upload,
  360 px mobile layout, offline PWA load, CSP console and static-asset routing.

## Deferred ideas

- Turn-radius feasibility checks.
- Multi-file batch conversion.
- Full RTZ XSD validation and lossless preservation of multiple schedules,
  ETD/windows, optional RouteInfo/Leg attributes and manufacturer extensions.
