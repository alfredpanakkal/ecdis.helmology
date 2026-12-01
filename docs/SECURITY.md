# Security & Privacy

## Data flow guarantee

Route files never leave the browser. All parsing and writing happens in a Web
Worker; the file content is only ever in memory. The Network-tab check is part
of the manual test list: with DevTools open, converting a file must produce no
request carrying it. If that ever stops being true, the "Your file stays in
your browser" statement in the UI must be removed.

- No analytics, no third-party scripts, no fonts from CDNs.
- No secrets in client code or the repo. `.env*` is gitignored.

## Input hardening

- File-size cap: 5 MB, checked in the worker before parsing.
- RTZ guard: direct RTZ files and extracted RTZ entries are capped at the IEC
  1 MB uncompressed limit. RTZP compressed input is capped at 10 MB; exactly
  one `.rtz` required; unsafe paths rejected. RTZ text is decoded as strict UTF-8.
- Timeout: the client terminates the worker after 30 s (protects against
  pathological inputs, not a security boundary).
- All text parsed as UTF-8 with BOM stripping in the tabular parsers.

## Content Security Policy

`public/_headers` (Cloudflare static assets) sets for all routes:

- `default-src 'self'`
- `img-src 'self' data: blob: https://tile.openstreetmap.org`
- `script-src 'self' blob:` and `worker-src 'self' blob:` (module worker +
  MapLibre workers)
- `style-src 'self' 'unsafe-inline'` (app styles include inline theme handling)
- `connect-src 'self' https://tile.openstreetmap.org`
- `frame-ancestors 'none'`, `object-src 'none'`
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`

Before deploy: confirm MapLibre and the PWA service worker still work under
this CSP (check the console for violations) and confirm the tile host. If the
map tile host changes, update both `img-src`, `connect-src` and the UI source.

## Integrity rules

- No fake success states or fabricated stats. When a route has error-severity
  warnings, no total distance is presented as valid.
- States stay distinct (explicit / inferred / partial / invalid) and are never
  merged silently.
- Every writer records a warning when it drops a field.

## Threat model summary

| Threat | Mitigation |
|---|---|
| Route file exfiltration | All work in-worker; CSP blocks third-party endpoints |
| Malformed XML | XML syntax validation before parsing; errors are user-safe strings |
| Zip bomb | Unzipped-size cap in rtzp.ts |
| Path traversal in archives | Explicit `..` / leading-slash rejection |
| Hanging worker | Client timeout with termination |
| Clickjacking | frame-ancestors 'none' |
| Supply chain | Minimal dependencies; no new deps without approval |
