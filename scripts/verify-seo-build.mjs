import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const baseUrl = 'http://127.0.0.1:8791';
const expectedHost = 'https://ecdis.helmology.com';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function readDist(path) {
  return readFile(resolve(dist, path), 'utf8');
}

async function exists(path) {
  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function pagePathFromUrl(url) {
  const pathname = new URL(url).pathname;
  return pathname.endsWith('/')
    ? resolve(dist, `.${pathname}`, 'index.html')
    : resolve(dist, `.${pathname}`);
}

async function verifyBuiltAssets() {
  const robots = await readDist('robots.txt');
  const sitemap = await readDist('sitemap.xml');

  assert(robots.includes('User-agent: *'), 'robots.txt is missing its user-agent rule');
  assert(robots.includes(`Sitemap: ${expectedHost}/sitemap.xml`), 'robots.txt does not point to the canonical sitemap');
  assert(XMLValidator.validate(sitemap) === true, 'sitemap.xml is not well-formed XML');

  const parsed = new XMLParser().parse(sitemap);
  const entries = parsed.urlset?.url ?? [];
  const urls = (Array.isArray(entries) ? entries : [entries]).map((entry) => entry.loc);
  assert(urls.length === 13, `Expected 13 sitemap URLs, found ${urls.length}`);
  assert(new Set(urls).size === urls.length, 'sitemap.xml contains duplicate URLs');

  const titles = new Set();
  const descriptions = new Set();
  const pageHtml = [];

  for (const url of urls) {
    assert(new URL(url).origin === expectedHost, `Unexpected sitemap origin: ${url}`);
    const filePath = pagePathFromUrl(url);
    assert(filePath.startsWith(dist), `Sitemap URL escapes dist directory: ${url}`);
    assert(await exists(filePath), `Sitemap URL has no built HTML file: ${url}`);

    const html = await readFile(filePath, 'utf8');
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1]?.trim();
    const description = html.match(/<meta\s+name="description"\s+content="([^"]+)"/)?.[1]?.trim();
    const canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/)?.[1];

    assert(title, `Missing title: ${url}`);
    assert(description, `Missing meta description: ${url}`);
    assert(canonical === url, `Canonical mismatch on ${url}: ${canonical}`);
    assert(!titles.has(title), `Duplicate title: ${title}`);
    assert(!descriptions.has(description), `Duplicate description: ${description}`);
    titles.add(title);
    descriptions.add(description);

    const jsonLdBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    for (const block of jsonLdBlocks) JSON.parse(block[1]);
    pageHtml.push({ url, html });
  }

  const notFound = await readDist('404.html');
  assert(notFound.includes('name="robots" content="noindex, follow"'), '404 page must be noindex');
  assert(notFound.includes('<h1>This waypoint doesn\'t exist.</h1>'), 'branded 404 page content is missing');

  for (const asset of ['favicon.svg', 'og-image.svg', 'seo-pages.css']) {
    assert(await exists(resolve(dist, asset)), `Missing built public asset: ${asset}`);
  }

  for (const { url, html } of pageHtml) {
    const links = [...html.matchAll(/href="(\/[^"#?]*)"/g)].map((match) => match[1]);
    for (const link of links) {
      const target = link.endsWith('/') ? `${link}index.html` : link;
      const targetPath = resolve(dist, `.${target}`);
      assert(targetPath.startsWith(dist), `Unsafe internal link on ${url}: ${link}`);
      assert(await exists(targetPath), `Broken internal link on ${url}: ${link}`);
    }
  }

  console.log(`SEO build validation passed: ${urls.length} canonical pages, valid XML, unique metadata, valid JSON-LD and internal links.`);
}

async function waitForServer(child, url, getOutput) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Vite preview exited before becoming ready: ${getOutput()}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) {
        await response.body?.cancel();
        return;
      }
    } catch {
      // The local preview is still starting.
    }
    await delay(500);
  }
  throw new Error('Vite preview did not become ready within 45 seconds');
}

async function verifyStaticPreviewRouting() {
  const child = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '8791', '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });

  try {
    await waitForServer(child, `${baseUrl}/robots.txt`, () => output);
    console.log('Vite production preview is ready.');

    const checks = [
      ['/robots.txt', 'text/plain'],
      ['/sitemap.xml', 'xml'],
      ['/', 'text/html'],
      ['/rtz-converter/', 'text/html'],
      ['/rtzp-converter/', 'text/html'],
      ['/furuno-converter/', 'text/html'],
      ['/jrc-converter/', 'text/html'],
      ['/gpx-kml-converter/', 'text/html'],
      ['/guides/', 'text/html'],
      ['/guides/faq/', 'text/html'],
    ];

    for (const [path, expectedType] of checks) {
      const response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(5_000) });
      console.log(`Verified ${path}: HTTP ${response.status}`);
      const contentType = response.headers.get('content-type') ?? '';
      assert(response.status === 200, `${path} returned HTTP ${response.status}`);
      assert(contentType.includes(expectedType), `${path} returned unexpected content type: ${contentType}`);
      const body = await response.text();
      if (path === '/robots.txt') assert(body.includes('Sitemap:'), 'robots.txt response is not the robots file');
      if (path === '/sitemap.xml') assert(body.includes('<urlset'), 'sitemap.xml response is not XML');
    }

    const wranglerConfig = JSON.parse(await readFile(resolve(root, 'wrangler.jsonc'), 'utf8'));
    assert(wranglerConfig.assets?.not_found_handling === '404-page', 'Cloudflare must use 404-page handling for unknown URLs');

    console.log('Static preview smoke test passed: crawl endpoints and landing pages return 200. Cloudflare 404-page behavior is configured and checked by Wrangler dry-run.');
    if (process.env.RUN_LIGHTHOUSE === 'true') await runLighthouse();
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), delay(3_000)]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }
}

async function runLighthouse() {
  const reports = [
    { preset: 'mobile', output: '/tmp/ecdis-lighthouse-mobile.json' },
    { preset: 'desktop', output: '/tmp/ecdis-lighthouse-desktop.json' },
  ];

  for (const report of reports) {
    const args = [
      '--yes',
      'lighthouse@12.8.2',
      `${baseUrl}/`,
      '--only-categories=accessibility,best-practices,seo',
      '--chrome-flags=--headless --no-sandbox',
      '--max-wait-for-load=15000',
      '--max-wait-for-fcp=10000',
      ...(report.preset === 'desktop' ? ['--preset=desktop'] : []),
      '--output=json',
      `--output-path=${report.output}`,
      '--quiet',
    ];

    await new Promise((resolvePromise, reject) => {
      const child = spawn('npx', args, { cwd: root, stdio: 'inherit', env: process.env, detached: process.platform !== 'win32' });
      const timeout = setTimeout(() => {
        try {
          if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
          else child.kill('SIGTERM');
        } catch {
          child.kill('SIGTERM');
        }
        reject(new Error(`Lighthouse ${report.preset} exceeded the 90-second audit limit`));
      }, 90_000);
      child.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.on('exit', (code) => {
        clearTimeout(timeout);
        code === 0
          ? resolvePromise()
          : reject(new Error(`Lighthouse ${report.preset} exited with code ${code}`));
      });
    });

    const result = JSON.parse(await readFile(report.output, 'utf8'));
    const scores = Object.fromEntries(
      Object.entries(result.categories).map(([key, value]) => [key, Math.round(value.score * 100)]),
    );
    const metrics = Object.fromEntries(
      ['largest-contentful-paint', 'interaction-to-next-paint', 'cumulative-layout-shift', 'total-blocking-time']
        .map((key) => [key, result.audits[key]?.displayValue ?? 'not reported']),
    );
    console.log(`Lighthouse ${report.preset}: ${JSON.stringify({ scores, metrics })}`);
  }
}

await verifyBuiltAssets();
if (process.env.RUN_LIGHTHOUSE === 'true') await verifyStaticPreviewRouting();
