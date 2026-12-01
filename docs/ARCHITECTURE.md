# Architecture

## Layers

```
src/
  core/          Pure logic. Zero DOM / React / Preact imports.
    model.ts       Types: FormatId, Waypoint, Route, ConvertOptions, warnings
    geodetic.ts    Coordinate parse/format, GC/RL distances, GC densification
    validator.ts   validateRoute(route) -> ConversionWarning[]
    rtzp.ts        RTZP ZIP container (fflate), zip-bomb guard
    parsers/       rtz.ts, furuno.ts, jrc.ts, index.ts (auto-detect)
    delimited.ts   RFC 4180-style quoted CSV / TSV record parser
    writers/       rtz.ts, gpx.ts, kml.ts, csv.ts (generic + Furuno), index.ts
  worker/
    route.worker.ts  Entrypoint: cap -> parse -> validate -> write -> stats
    client.ts        Promise wrapper with timeout and worker termination
  ui/
    main.ts, styles.css  Plain TypeScript + MapLibre, no framework
```

## Data flow

1. UI hands a `File` to `client.convertRoute()`.
2. The client spawns a module Web Worker, posts `{ fileBytes, filename,
   sourceFormat, options }` with a request id, enforces a timeout (30 s) and
   terminates the worker on expiry.
3. The worker checks the file-size cap (5 MB), auto-detects the format when
   not given (error on unknown, never a guess), parses to a `Route`, runs
   `validateRoute`, writes the target format, computes stats.
4. Distance is computed only when the route has no error-severity warnings;
   otherwise stats carry NaN and a `DISTANCE_NOT_COMPUTED` warning is added.
5. The worker posts `ConvertResponse` plus `densifiedPoints`, transferring the
   output buffer. Errors are user-safe strings, never stack traces.

## Core rules

- `src/core/` has zero DOM imports. This is enforced by convention and by the
  vitest node environment (a DOM import fails tests).
- States stay distinct: `explicit` vs `inferred` geometry source; parsers
  never silently default.
- Invalid coordinates keep their value in the model and are flagged with
  error-severity warnings; downstream steps must check severity before
  presenting results as valid.

## Geodetic engine

Spherical earth model, `EARTH_RADIUS_NM = 3440.065`. Distances are an
approximation; the UI labels them as such. Great-circle densification
(`densifyGcNm`) interpolates in unit-vector space so anti-meridian crossings
stay on the short arc. Rhumb-line distance uses the isometric-latitude
formula with a `cos(phi)` fallback for pure east-west legs; longitude
differences are wrapped into (-180, 180] by `deltaLonRad`.

## Formats

| Format | Direction | Notes |
|---|---|---|
| RTZ 1.0 / 1.2 | in + out | modelled waypoint/incoming-leg fields; legacy v1.0 and v1.2 manual ETA/speed schedules; not full XSD or extension preservation |
| RTZP | in | one .rtz; 10 MB compressed input cap; 1 MB extracted RTZ cap; traversal guard |
| Furuno CSV/TXT | in + out | layout UNVERIFIED |
| JRC CSV | in | layout UNVERIFIED |
| GPX 1.1 | out | drops XTD/radius/speeds/ETA/geometry with warnings |
| KML | out | same drops, names XML-escaped |
| generic CSV | out | coordinates only |

Auto-detection uses extension first, then content sniffing for ZIP/XML. When
it cannot decide it raises "Unknown format" instead of guessing.
