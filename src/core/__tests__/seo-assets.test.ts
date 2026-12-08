import { readFileSync } from 'node:fs';
import { XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('technical SEO assets', () => {
  it('publishes a crawlable robots policy with the canonical sitemap URL', () => {
    const robots = read('../../../public/robots.txt');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://ecdis.helmology.com/sitemap.xml');
  });

  it('publishes a well-formed sitemap containing the canonical homepage only', () => {
    const sitemap = read('../../../public/sitemap.xml');
    expect(XMLValidator.validate(sitemap)).toBe(true);
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain('<loc>https://ecdis.helmology.com/</loc>');
    expect(sitemap.match(/<url>/g)).toHaveLength(1);
  });

  it('includes a descriptive title, description, robots directive and canonical URL', () => {
    const html = read('../../../index.html');
    expect(html).toContain('<title>Free ECDIS Route Converter');
    expect(html).toMatch(/<meta\s+name="description"/);
    expect(html).toContain('<link rel="canonical" href="https://ecdis.helmology.com/"');
    expect(html).toContain('<meta name="robots" content="index, follow');
  });

  it('includes social metadata and valid WebApplication structured data', () => {
    const html = read('../../../index.html');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');

    const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(jsonLd).not.toBeNull();
    expect(JSON.parse(jsonLd![1])['@type']).toBe('WebApplication');
  });

  it('provides a local SVG favicon and 1200x630 social sharing image', () => {
    expect(read('../../../public/favicon.svg')).toContain('<svg');
    expect(read('../../../public/og-image.svg')).toContain('width="1200" height="630"');
  });
});
