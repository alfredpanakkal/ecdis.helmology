import { XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import favicon from '../../../public/favicon.svg?raw';
import ogImage from '../../../public/og-image.svg?raw';
import robots from '../../../public/robots.txt?raw';
import sitemap from '../../../public/sitemap.xml?raw';
import rtzPage from '../../../public/rtz-converter/index.html?raw';
import rtzpPage from '../../../public/rtzp-converter/index.html?raw';
import furunoPage from '../../../public/furuno-converter/index.html?raw';
import jrcPage from '../../../public/jrc-converter/index.html?raw';
import gpxKmlPage from '../../../public/gpx-kml-converter/index.html?raw';
import notFoundPage from '../../../public/404.html?raw';
import wranglerConfig from '../../../wrangler.jsonc?raw';
import guideHub from '../../../public/guides/index.html?raw';
import rtzGuide from '../../../public/guides/what-is-rtz/index.html?raw';
import formatsGuide from '../../../public/guides/rtz-vs-gpx-kml/index.html?raw';
import verifyGuide from '../../../public/guides/verify-converted-route/index.html?raw';
import transferGuide from '../../../public/guides/transfer-routes-between-ecdis/index.html?raw';
import privacyGuide from '../../../public/guides/route-file-privacy/index.html?raw';
import faqPage from '../../../public/guides/faq/index.html?raw';
import guideStyles from '../../../public/seo-pages.css?raw';

const landingPages = [
  { html: rtzPage, url: 'https://ecdis.helmology.com/rtz-converter/' },
  { html: rtzpPage, url: 'https://ecdis.helmology.com/rtzp-converter/' },
  { html: furunoPage, url: 'https://ecdis.helmology.com/furuno-converter/' },
  { html: jrcPage, url: 'https://ecdis.helmology.com/jrc-converter/' },
  { html: gpxKmlPage, url: 'https://ecdis.helmology.com/gpx-kml-converter/' },
  { html: guideHub, url: 'https://ecdis.helmology.com/guides/' },
  { html: rtzGuide, url: 'https://ecdis.helmology.com/guides/what-is-rtz/' },
  { html: formatsGuide, url: 'https://ecdis.helmology.com/guides/rtz-vs-gpx-kml/' },
  { html: verifyGuide, url: 'https://ecdis.helmology.com/guides/verify-converted-route/' },
  { html: transferGuide, url: 'https://ecdis.helmology.com/guides/transfer-routes-between-ecdis/' },
  { html: privacyGuide, url: 'https://ecdis.helmology.com/guides/route-file-privacy/' },
  { html: faqPage, url: 'https://ecdis.helmology.com/guides/faq/' },
];

describe('technical SEO assets', () => {
  it('publishes a crawlable robots policy with the canonical sitemap URL', () => {
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://ecdis.helmology.com/sitemap.xml');
  });

  it('publishes a well-formed sitemap containing every canonical landing page', () => {
    expect(XMLValidator.validate(sitemap)).toBe(true);
    expect(sitemap).toContain('<loc>https://ecdis.helmology.com/</loc>');
    for (const page of landingPages) expect(sitemap).toContain(`<loc>${page.url}</loc>`);
    expect(sitemap.match(/<url>/g)).toHaveLength(landingPages.length + 1);
  });

  it('includes homepage metadata and valid WebApplication structured data', () => {
    expect(indexHtml).toContain('<title>Free ECDIS Route Converter');
    expect(indexHtml).toContain('name="description"');
    expect(indexHtml).toContain('<link rel="canonical" href="https://ecdis.helmology.com/"');
    expect(indexHtml).toContain('property="og:image"');
    const jsonLd = indexHtml.split('<script type="application/ld+json">')[1]?.split('</script>')[0];
    const graph = JSON.parse(jsonLd!)['@graph'];
    expect(graph.some((item: { '@type'?: string }) => item['@type'] === 'WebApplication')).toBe(true);
    expect(graph.some((item: { '@type'?: string }) => item['@type'] === 'WebSite')).toBe(true);
    expect(graph.some((item: { '@type'?: string }) => item['@type'] === 'Organization')).toBe(true);
  });

  it('gives each landing page unique metadata, a canonical and breadcrumbs', () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const page of landingPages) {
      const title = page.html.split('<title>')[1]?.split('</title>')[0];
      expect(title).toBeTruthy();
      expect(titles.has(title!)).toBe(false);
      titles.add(title!);
      expect(page.html).toContain(`<link rel="canonical" href="${page.url}"`);
      const description = page.html.split('name="description" content="')[1]?.split('"')[0];
      expect(description).toBeTruthy();
      expect(descriptions.has(description!)).toBe(false);
      descriptions.add(description!);
      expect(page.html).toContain('aria-label="Breadcrumb"');
      expect(page.html).toContain('application/ld+json');
      expect(page.html).toContain('href="/"');
    }
  });

  it('uses a noindex 404 page and Cloudflare 404 handling', () => {
    expect(notFoundPage).toContain('<meta name="robots" content="noindex, follow">');
    expect(notFoundPage).toContain('<h1>This waypoint doesn\'t exist.</h1>');
    expect(JSON.parse(wranglerConfig).assets.not_found_handling).toBe('404-page');
  });

  it('provides TechArticle and breadcrumb structured data for editorial guides', () => {
    for (const page of [rtzGuide, formatsGuide, verifyGuide, transferGuide, privacyGuide]) {
      const jsonLd = page.split('<script type="application/ld+json">')[1]?.split('</script>')[0];
      const graph = JSON.parse(jsonLd!)['@graph'];
      expect(graph.some((item: { '@type'?: string }) => item['@type'] === 'TechArticle')).toBe(true);
      expect(graph.some((item: { '@type'?: string }) => item['@type'] === 'BreadcrumbList')).toBe(true);
    }
  });

  it('uses explicit standalone CSS values for guide pages', () => {
    expect(guideStyles).not.toContain('var(--');
  });

  it('keeps FAQ structured data synchronized with visible questions', () => {
    const faqJson = faqPage.split('<script type="application/ld+json">')[1]?.split('</script>')[0];
    const faq = JSON.parse(faqJson!);
    expect(faq['@type']).toBe('FAQPage');
    for (const entity of faq.mainEntity) expect(faqPage).toContain(entity.name);
  });

  it('provides a local SVG favicon and 1200x630 social image', () => {
    expect(favicon).toContain('<svg');
    expect(ogImage).toContain('width="1200" height="630"');
  });
});
