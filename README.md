# ecdis.helmology.com

Client-side ECDIS route file converter at ecdis.helmology.com. Converts between
RTZ v1.0 / v1.2, RTZP, Furuno CSV/TXT, JRC CSV, GPX 1.1, KML and generic CSV.
All conversion runs in a Web Worker in your browser: **no route file is ever
uploaded to any server.**

Part of the Helm series (helmology.com). A separate project from helm.navwarning.

## Status

| Phase | Scope | Status |
|---|---|---|
| 0–1 | Baseline, core validation and bounded RTZP extraction | merged (PR #1) |
| 2 | RTZ conversion correctness | draft PR #2; standards verification remains |
| 3 | Manufacturer compatibility and writer safety | draft PRs #4–#5; Furuno/JRC layouts remain UNVERIFIED |
| 4 | Frontend / MapLibre reliability | draft PR #3; browser verification remains |
| 5 | PWA, CSP and Cloudflare Worker Previews | draft PR #6; Preview URL verification remains |

Known unverified items:

- RTZ support follows the IEC PAS 61174-1:2021 route/waypoint/incoming-leg
  structure for the fields represented by the app. Full XSD validation,
  manufacturer extensions and all optional schedule fields are not yet retained.
- Furuno and JRC column layouts are documented assumptions. Real sample files
  from ships are needed. Until then these parsers are flagged "unverified".
- Total distance uses a spherical earth model (3440.065 NM radius). Not
  survey-grade.

## Development

```sh
npm install
npm run dev        # local dev server
npm run test       # vitest run
npm run typecheck  # tsc --noEmit
npm run build      # production build to dist/
```

## Safety rules

- Invalid input is flagged or rejected. Never clamped, rounded into range or
  defaulted (91 N and 181 E are invalid).
- Never guess hemisphere, coordinates, dates or leg geometry. A missing leg
  geometry is recorded as `geometrySource: 'inferred'` with a warning.
- Every writer emits a warning when it drops a field.
- GC densification is opt-in; generated points stay separate from the original
  waypoints.
- The UI always shows: "Verify on ECDIS before use. This tool does not certify
  route safety."

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — layers, data flow, module map
- [docs/AGENT_DESIGN.md](docs/AGENT_DESIGN.md) — how AI executor agents work on this repo
- [docs/TESTING.md](docs/TESTING.md) — test matrix and how to run it
- [docs/SECURITY.md](docs/SECURITY.md) — privacy, CSP, size caps, threat model
- [docs/ROADMAP.md](docs/ROADMAP.md) — remaining work and blockers
- [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) — Workers Builds and Preview settings
