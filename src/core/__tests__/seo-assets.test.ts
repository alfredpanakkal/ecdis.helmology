import { XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import favicon from '../../../public/favicon.svg?raw';
import ogImage from '../../../public/og-image.svg?raw';
import robots from '../../../public/robots.txt?raw';
import sitemap from '../../../public/sitemap.xml?raw';

describe('technical SEO assets', () => {
  it('publishes a crawlable robots policy with the canonical sitemap URL', () => {
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://ecdis.helmology.com/sitemap.xml');
  });

  it('publishes a well-formed sitemap containing the canonical homepage only', () => {
    expect(XMLValidator.validate(sitemap)).toBe(true);
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain('<loc>https://ecdis.helmology.com/</loc>');
    expect(sitemap.match(/<url>/g)).toHaveLength(1);
  });

  it('includes a descriptive title, description, robots directive and canonical URL', () => {
    expect(indexHtml).toContain('<title>Free ECDIS Route Converter');
    expect(indexHtml).toMatch(/<meta\s+name="description"/);
    expect(indexHtml).toContain('<link rel="canonical" href="https://ecdis.helmology.com/"');
    expect(indexHtml).toContain('<meta name="robots" content="index, follow');
  });

  it('includes social metadata and valid WebApplication structured data', () => {
    expect(indexHtml).toContain('property="og:title"');
    expect(indexHtml).toContain('property="og:description"');
    expect(indexHtml).toContain('property="og:image"');
    expect(indexHtml).toContain('name="twitter:card" content="summary_large_image"');

    const jsonLd = indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(jsonLd).not.toBeNull();
    expect(JSON.parse(jsonLd![1])['@type']).toBe('WebApplication');
  });

  it('provides a local SVG favicon and 1200x630 social sharing image', () => {
    expect(favicon).toContain('<svg');
    expect(ogImage).toContain('width="1200" height="630"');
  });
});
