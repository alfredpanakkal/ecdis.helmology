# Roadmap

## Completed and merged

- Phase 0: Vite + TypeScript scaffold, lockfile and reproducible CI.
- Phase 1: core model/geodetic/validation tests, bounded RTZP extraction and
  route-map gap handling. Merged to `main` in PR #1.

## In progress: Phase 2 — conversion correctness

- RTZ XML well-formedness, supported-version and required-route-name checks.
- Waypoint revision metadata and incoming-leg semantics.
- Route-level v1.2 manual schedule ETA/planned-speed mapping.
- Correct RTZ namespace and schedule output; explicit warnings for model fields
  that cannot be represented.
- RTZP compressed/uncompressed size limits aligned with IEC PAS 61174-1:2021.

Remaining Phase 2 verification:
- Confirm against the IEC PAS v1.2 normative test dataset, especially default
  waypoint behavior, schedule edge cases and schema-required fields.
- Decide whether to model/preserve multiple schedules, ETD/windows, extensions
  and additional RouteInfo/Leg attributes. Do not silently discard these.
- Full XSD validation is not yet implemented; XML syntax checking is not XSD
  conformance checking.

## Blockers requiring real ship samples

1. Real Furuno and JRC route exports are needed to verify their assumed CSV/TXT
   layouts. Until then these parsers remain labelled UNVERIFIED.
2. Confirm the map tile host (currently OpenStreetMap placeholder) and keep it
   synchronized with `public/_headers`.

## Remaining product verification

- Manual browser checks: conversion, no file upload in Network tab, 360 px
  mobile layout, offline PWA load and CSP console.
- Verify the Cloudflare Workers static-assets preview/deploy commands and
  custom-domain configuration. Production deployment remains user-controlled.

## Deferred ideas

- Turn-radius feasibility checks.
- Multi-file batch conversion.
