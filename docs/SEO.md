# SEO operations — ecdis.helmology.com

## Automated checks

Run the production build and static SEO checks:

```sh
npm ci
npm run build
npm run audit:seo
```

The audit verifies that:

- The sitemap is valid XML and every listed URL has a built HTML page.
- Canonical URLs match the sitemap and are unique.
- Titles and meta descriptions are present and unique.
- JSON-LD blocks parse as valid JSON.
- Internal links point to built files.
- Robots, sitemap, format landing pages and guide pages are served by the Vite production preview.
- Cloudflare is configured with `not_found_handling: "404-page"`.

Wrangler's deployment dry-run is also part of CI.

## Lighthouse

To run mobile and desktop Lighthouse audits locally, install a supported Chrome/Chromium browser and run:

```sh
npm run build
npm run audit:lighthouse
```

The audit reports SEO, accessibility and best-practices scores for mobile and desktop. Lighthouse output is diagnostic; scores are not hard-coded as deployment gates. The current CI environment did not reliably complete the browser audit, so run this command in a browser-equipped environment before release and retain the generated console results with the release record.

## Google Search Console release checklist

After the PR is merged and the Cloudflare deployment is live:

1. Verify the `ecdis.helmology.com` domain property in Google Search Console using the DNS TXT record provided by Google.
2. Confirm `https://ecdis.helmology.com/robots.txt` returns plain text and references the sitemap.
3. Confirm `https://ecdis.helmology.com/sitemap.xml` returns XML with the published canonical URLs.
4. Submit `https://ecdis.helmology.com/sitemap.xml` in Search Console.
5. Use URL Inspection for the homepage, each format landing page and the guide hub.
6. Check Google's selected canonical against the declared canonical.
7. Monitor indexing, crawl errors and Core Web Vitals after Google has collected sufficient field data.

Search Console ownership verification and sitemap submission require access to the domain's DNS provider and the Google account. They cannot be completed from this repository alone.

## Known SEO limitations

- Furuno and JRC CSV/TXT layouts remain unverified against representative equipment exports.
- SVG social sharing images are not supported by every social platform. A PNG fallback is recommended for broader compatibility.
- Lighthouse has not produced a stable CI result in the current runner; complete the browser-equipped local audit before release.
- The main application JavaScript bundle is approximately 811 KB uncompressed (221 KB gzipped). Review lazy-loading MapLibre and other non-critical code as a separate performance task.
