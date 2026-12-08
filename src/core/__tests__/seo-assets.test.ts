import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../../../');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

describe('technical SEO assets', () => {
  it('publishes a crawlable robots policy with the canonical sitemap URL', () => {
    const robots = read('public/robots.txt');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://ecdis.helmology.com/sitemap.xml');
  });

  it('publishes a valid sitemap containing the canonical homepage only', () => {
    const sitemap = read('public/sitemap.xml');
    expect(sitemap).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain('<loc>https://ecdis.helmology.com/</loc>');
    expect(sitemap.match(/<url>/g)).toHaveLength(1);
  });

  it('includes unique page metadata and a self-referencing canonical URL', () => {
    const html = read('index.html');
    expect(html).toContain('<title>Free ECDIS Route Converter');
    expect(html).toMatch(/<meta\s+name="description"/);
    expect(html).toContain('<link rel="canonical" href="https://ecdis.helmology.com/"');
    expect(html).toContain('<meta name="robots" content="index, follow');
  });

  it('includes social metadata and WebApplication structured data', () => {
    const html = read('index.html');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('"@type": "WebApplication"');
  });

  it('provides a local SVG favicon and social sharing image', () => {
    expect(read('public/favicon.svg')).toContain('<svg');
    expect(read('public/og-image.svg')).toContain('width="1200" height="630"');
  });
});
