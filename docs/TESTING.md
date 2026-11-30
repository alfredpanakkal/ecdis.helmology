# Testing

Run with `npm run test` (vitest, node environment). Typecheck with
`npm run typecheck`. `src/core/` is DOM-free, so everything in it is
node-testable.

## Layout

Tests live in `src/core/__tests__/`:

- `geodetic.test.ts` — coordinate parsing and formatting, distances
- `validator.test.ts` — one test per validation check
- `rtz.test.ts` — RTZ parse/write round trip, RTZP container guards
- `tabular.test.ts` — Furuno/JRC parsers, GPX/KML/CSV writers

## Test matrix

### Coordinates (`parseCoordinate`)
- Accept: plain DD (`12.5`, `-12.5`, `+100`), DMM (`12 30.500 N`, `N 12 30.500`),
  DMS (`12 30 30.5 N`), hemisphere letters N/S/E/W with correct signs.
- Reject: `91 N`, `181 E`, plain out-of-range numbers, minutes >= 60,
  seconds >= 60, `-12 S` / `-12 W` / `+12 S` (sign conflicts with hemisphere),
  N/S on a longitude, E/W on a latitude, empty/whitespace, non-numeric,
  two hemisphere letters, letter mid-string (`12 N 30`), four components.
- Never clamps: the caller receives `null`, not a corrected value.

### Formatting (`formatDmm`)
- DDD°MM.mmm'E/W / DD°MM.mmm'N/S padding.
- 59.9996 minutes rounds to `02°00.000'N` (carried into degrees), never 60.000.
- Round trip through `parseCoordinate` for edge values including ±89.9999 and
  ±179.999999.

### Distances
- Anti-meridian: GC and RL, 179E -> 179W at the equator is ~120 NM (2 degrees
  of longitude), not 358 degrees.
- East-west RL case: along the 60N parallel, matches
  `deltaLon * cos(phi) * R` exactly.
- Coincident points return 0. RL >= GC for the same leg.
- Reference: London (51.5074, -0.1278) to Paris (48.8566, 2.3522) = 343.5 km
  per movable-type.co.uk's haversine example = 185.5 NM (asserted 184-187).
- Densification: no points for short legs or zero step; intermediate points
  stay on the short arc across the anti-meridian.

### Validator
One test per check: fewer than 2 waypoints, out-of-range lat/lon (value left
untouched in the model), NaN coordinates, negative turn radius / XTDs,
`speedMin > speedMax`, consecutive duplicate positions, and a clean route
returning zero warnings.

### RTZ / RTZP
- Parse: waypoint named `007` stays a string, explicit geometry, schedule
  ETA/planned speed read.
- Missing `geometryType` -> `geometrySource: 'inferred'` + warning.
- Out-of-range and non-numeric coordinates -> error warnings, value untouched.
- Round trip v1.2: zero coordinate drift, name/XTD/radius/geometry/speeds/ETA
  preserved; v1.0 warns that ETA is dropped; round trip passes validation.
- RTZP: one .rtz parses; no .rtz, two .rtz files, and `../evil.rtz` paths
  rejected with clear errors.

### Tabular
- Furuno/JRC parsers: coordinates via `parseCoordinate`, `PARSER_UNVERIFIED`
  warning present, invalid coordinates produce errors. Quoted delimiters,
  escaped quotes, tab-delimited Furuno input and strict UTF-8 are covered.
- Delimited parser: quoted fields, embedded CRLF, BOM, empty rows and malformed
  quoting are covered. Manufacturer column layouts remain unverified.
- Writers: exactly the expected dropped-field warnings per writer; GPX and KML
  escape names (`WP&1`, `T<R`); Furuno writer flagged `unverified`.

## Not covered by automated tests (manual)

- The worker wrapper itself (spawn, timeout, termination) — DevTools check.
- UI behaviours: phone width at 360 px, drag-and-drop, download, MapLibre
  rendering, offline PWA load.
- No-network guarantee: convert a file with the Network tab open and confirm
  no request carries the file.
