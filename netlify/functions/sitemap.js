const { fetchCatalog } = require('../lib/catalog');
const { GUIDE_LINKS } = require('../lib/layout');

const SITE = 'https://christos.fashion';

// lastmod must reflect a real content change — Google ignores lastmod on
// sites where it is always "today". Bump a date here when that page's
// content meaningfully changes.
const STATIC_URLS = [
  ['/', '2026-09-25', ['/assets/photos/fof-white-portrait.jpg', '/assets/brand/og-default-v2.jpg']],
  ['/shop.html', '2026-09-25'],
  ['/guides/', '2026-09-25'],
  ...GUIDE_LINKS.map(([href]) => [href, '2026-09-25', [`/assets/brand/og-${href.replace('/guides/', '').replace('.html', '')}.jpg`]]),
  ['/about.html', '2026-09-25', ['/assets/photos/fof-white-portrait.jpg']],
  ['/faq.html', '2026-09-25'],
  ['/contact.html', '2026-09-25'],
  ['/shipping.html', '2026-09-25'],
  ['/returns.html', '2026-09-25'],
  ['/privacy.html', '2026-09-25'],
  ['/terms.html', '2026-09-25'],
];
// The last guide in GUIDE_LINKS is not in the footer list but is a real page.
const EXTRA_GUIDES = ['/guides/what-is-christian-streetwear.html'];

// Collections are only advertised when they actually contain products —
// an empty collection is thin content (and served noindex).
const COLLECTION_MATCHERS = [
  ['christian-shirts', p => p.category === 'shirts'],
  ['christian-hats', p => p.category === 'hats'],
  ['therapy', p => p.collections.includes('therapy')],
  ['faith-over-fear', p => p.collections.includes('faith-over-fear')],
  ['jesus-saves', p => p.collections.includes('jesus-saves')],
];

function urlEntry(loc, lastmod, images) {
  const imgs = (images || []).filter(Boolean).slice(0, 6)
    .map(src => `<image:image><image:loc>${xml(src.startsWith('http') ? src : SITE + src)}</image:loc></image:image>`).join('');
  return `  <url><loc>${xml(loc.startsWith('http') ? loc : SITE + loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}${imgs}</url>`;
}
function wrap(entries) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries.join('\n')}\n</urlset>`;
}

exports.handler = async () => {
  const staticEntries = STATIC_URLS.concat(EXTRA_GUIDES.filter(g => !STATIC_URLS.some(s => s[0] === g)).map(g => [g, '2026-09-25', [`/assets/brand/og-${g.replace('/guides/', '').replace('.html', '')}.jpg`]]))
    .map(([loc, lastmod, imgs]) => urlEntry(loc, lastmod, imgs));
  try {
    const products = await fetchCatalog(process.env);
    const newest = products.map(p => (p.updatedAt || '').slice(0, 10)).filter(Boolean).sort().pop() || null;
    const collections = COLLECTION_MATCHERS.filter(([, m]) => products.some(m)).map(([slug, m]) => {
      const imgs = products.filter(m).map(p => p.image);
      return urlEntry(`/collections/${slug}`, newest, imgs);
    });
    const productEntries = products.map(p => urlEntry(p.productUrl, p.updatedAt ? String(p.updatedAt).slice(0, 10) : null, p.images && p.images.length ? p.images : [p.image]));
    return { statusCode: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=21600' }, body: wrap(staticEntries.concat(collections, productEntries)) };
  } catch (err) {
    console.error('sitemap error:', err.message);
    return { statusCode: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, body: wrap(staticEntries) };
  }
};

function xml(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
