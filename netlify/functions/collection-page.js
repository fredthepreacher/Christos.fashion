const { fetchCatalog } = require('../lib/catalog');
const L = require('../lib/layout');
const { isPreview, acceptsOrders } = require('../lib/runtime');
const { MEANINGS, meaningFor } = require('../lib/meanings');
const { productFacts } = require('../lib/facts');

// Server-rendered collection pages. Also serves /shop.html (slug "all"), so
// the full catalog is crawlable HTML — AI answer engines (ChatGPT search,
// Perplexity, Claude) mostly don't execute JavaScript, and the old shop grid
// was JS-only.
const COLLECTIONS = {
  all: {
    name: 'Shop All', crumb: 'Shop', eyebrow: 'The Full Collection',
    title: 'Christian apparel for <em>everyday believers.</em>',
    intro: 'Every Christos.Fashion design in one place: Christian t-shirts in sizes up to 5XL and statement hats, including <a href="/collections/faith-over-fear">Faith Over Fear</a>, <a href="/collections/jesus-saves">Jesus Saves</a> and <a href="/collections/therapy">the Therapy Collection</a>. Each piece is printed to order through our print partner Printify, checkout is secured by Stripe, and US shipping is free on orders of $50 or more.',
    match: () => true,
    seoTitle: 'Shop Christian T-Shirts & Hats | Christos.Fashion',
    seoDescription: 'Every Christos.Fashion design: Christian t-shirts (up to 5XL) and hats — Faith Over Fear, Jesus Saves, the Therapy Collection. Free US shipping on $50+.',
    canonical: 'https://christos.fashion/shop.html',
  },
  therapy: {
    name: 'The Therapy Collection', crumb: 'The Therapy Collection', eyebrow: 'One Source of Hope',
    title: 'Faith for the battles <em>no one else can see.</em>',
    intro: 'The Therapy Collection is a set of embroidered Christian statement caps — <strong>Scripture Is My Therapy</strong> and <strong>Prayer Is My Therapy</strong> — built on one idea: God’s Word and prayer are where believers take what weighs on them. They’re declarations of faith, not medical advice, and they sit comfortably alongside professional care. <a href="/guides/scripture-is-my-therapy-meaning.html">Read what the collection means</a>.',
    match: p => p.collections.includes('therapy'),
    seoTitle: 'Scripture & Prayer Is My Therapy Hats | Christos.Fashion',
    seoDescription: 'The Therapy Collection: Scripture Is My Therapy and Prayer Is My Therapy embroidered Christian caps. Adjustable, multiple colors, free US shipping $50+.',
  },
  'christian-shirts': {
    name: 'Christian Shirts', crumb: 'Christian Shirts', eyebrow: 'Wear the Message',
    title: 'Christian <span style="white-space:nowrap">t-shirts</span> <em>built for everyday faith.</em>',
    intro: 'Christian graphic tees with messages worth carrying — <strong>Faith Over Fear</strong>, <strong>Built by Faith</strong>, <strong>Pray. Work. Repeat.</strong>, <strong>Work Hard, God First</strong> and <strong>I Thought It Was Over</strong>. Sizes run up to 5XL depending on the shirt, every one is printed to order, and each design is tied to a verse — tap any design to read the meaning behind it.',
    match: p => p.category === 'shirts',
    seoTitle: 'Christian T-Shirts — Faith Over Fear & More | Christos.Fashion',
    seoDescription: 'Christian t-shirts: Faith Over Fear, Built by Faith, Pray Work Repeat, Work Hard God First and more. Sizes up to 5XL, printed to order, free US shipping $50+.',
  },
  'christian-hats': {
    name: 'Christian Hats', crumb: 'Christian Hats', eyebrow: 'Faith Above the Fold',
    title: 'Christian hats <em>that start conversations.</em>',
    intro: 'Christian hats for everyday wear: the <strong>Jesus Saves trucker hat</strong> (structured foam front, mesh back, snapback) and the embroidered <strong>Therapy Collection</strong> caps. Hats are one size with an adjustable closure, printed or embroidered to order, and ship free with any US order of $50 or more.',
    match: p => p.category === 'hats',
    seoTitle: 'Christian Hats — Jesus Saves & Faith Caps | Christos.Fashion',
    seoDescription: 'Christian hats: the Jesus Saves trucker hat plus embroidered Scripture Is My Therapy and Prayer Is My Therapy caps. Adjustable fit, free US shipping $50+.',
  },
  'faith-over-fear': {
    name: 'Faith Over Fear', crumb: 'Faith Over Fear', eyebrow: 'Choose What Gets the Final Word',
    title: 'Faith over fear, <em>every day.</em>',
    intro: '“Faith Over Fear” comes from 2 Timothy 1:7 — <em>“For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind.”</em> The Christos.Fashion Faith Over Fear tee carries that verse as a daily decision in gold cross typography, in multiple colors and sizes. <a href="/guides/faith-over-fear-meaning.html">Read the meaning and the verses behind it</a>.',
    match: p => p.collections.includes('faith-over-fear'),
    seoTitle: 'Faith Over Fear Shirt — Christian Tee | Christos.Fashion',
    seoDescription: 'The Faith Over Fear Christian t-shirt — gold cross typography inspired by 2 Timothy 1:7. Multiple colors, sizes XS–3XL, free US shipping on $50+.',
  },
  'jesus-saves': {
    name: 'Jesus Saves', crumb: 'Jesus Saves', eyebrow: 'The Gospel in Two Words',
    title: 'Jesus saves. <em>Wear the message.</em>',
    intro: '“Jesus Saves” is the center of the Christian Gospel — <em>“For whosoever shall call upon the name of the Lord shall be saved”</em> (Romans 10:13). The Christos.Fashion Jesus Saves trucker hat puts those two words on a classic white-and-black snapback: structured foam front, breathable mesh back, one size fits most. <a href="/guides/jesus-saves-meaning.html">What “Jesus Saves” means</a>.',
    match: p => p.collections.includes('jesus-saves'),
    seoTitle: 'Jesus Saves Hat — Christian Trucker Snapback | Christos.Fashion',
    seoDescription: 'The Jesus Saves trucker hat — a white-and-black Christian snapback with a structured foam front and mesh back. One size fits most, free US shipping on $50+.',
  },
};

const FILTERS = [
  ['all', '/shop.html', 'All'],
  ['christian-shirts', '/collections/christian-shirts', 'Shirts'],
  ['christian-hats', '/collections/christian-hats', 'Hats'],
  ['therapy', '/collections/therapy', 'Therapy Collection'],
  ['faith-over-fear', '/collections/faith-over-fear', 'Faith Over Fear'],
  ['jesus-saves', '/collections/jesus-saves', 'Jesus Saves'],
];

exports.handler = async (event) => {
  const page = await handle(event);
  if (isPreview(event) && page.headers) page.headers['X-Robots-Tag'] = 'noindex, nofollow';
  return page;
};

async function handle(event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') return { statusCode: 405, body: 'Method not allowed' };
  // The /collections/* rewrite does not reliably populate the slug query
  // parameter, so fall back to the path. /shop.html and /shop map to "all".
  const qSlug = (event.queryStringParameters && event.queryStringParameters.slug) || '';
  const path = event.path || (event.rawUrl ? new URL(event.rawUrl).pathname : '');
  const pMatch = path.match(/\/collections\/([^?]+?)\/?$/);
  const isShopPath = /^\/shop(\.html)?\/?$/.test(path);
  let requested = isShopPath ? 'all' : (pMatch ? pMatch[1] : qSlug);
  try { requested = decodeURIComponent(requested); } catch { /* malformed escape: falls through to the 404 below */ }
  let slug = requested.replace(/^\/+|\/+$/g, '') || 'all';

  // /collections/all duplicated /shop.html — consolidate on /shop.html.
  if (slug === 'all' && pMatch) {
    return { statusCode: 301, headers: { Location: '/shop.html', 'Cache-Control': 'public, max-age=3600' }, body: '' };
  }
  const cfg = COLLECTIONS[slug];
  if (!cfg) return response(404, simplePage('Collection not found', 'Not Found', 'This collection <em>doesn’t exist.</em>', 'Browse the full Christos.Fashion collection instead.'), 'noindex, follow');
  try {
    const products = (await fetchCatalog(process.env)).filter(cfg.match);
    // An empty collection is still served so links keep working, but it is
    // not indexed (thin content). Meta tag and header come from one value.
    const robots = products.length ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, follow';
    return response(200, render(cfg, slug, products, robots, { ordersOpen: acceptsOrders(event) }), robots);
  } catch (err) {
    console.error('collection-page error:', err.message);
    return response(503, simplePage('Temporarily unavailable', 'One Moment', 'We couldn’t load <em>the collection.</em>', 'Please try again shortly.'), 'noindex, nofollow');
  }
}

const esc = L.esc;
const money = L.money;

function buildCollectionFaq(cfg, slug, products, ordersOpen = true) {
  const names = products.map(p => p.cleanTitle);
  const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : (a[0] || '');
  const prices = products.flatMap(p => p.variants.map(v => v.price)).filter(Number.isFinite);
  const lo = prices.length ? Math.min(...prices) : null;
  const N = slug === 'all' ? 'The Christos.Fashion collection' : cfg.name;
  const bare = slug === 'all' ? 'Christos.Fashion' : cfg.name.replace(/^The\s+/i, '');
  const pairs = [];
  // First, because it is the answer that changes what a shopper does next.
  if (!ordersOpen) pairs.push(['Can I order right now?', 'Not yet. Orders open soon. You can browse every design now and add pieces to your bag, and the bag is saved on your device until checkout opens.']);
  pairs.push([slug === 'all' ? 'What does Christos.Fashion sell?' : `What is ${/^The\s/i.test(cfg.name) ? cfg.name : 'the ' + cfg.name + ' collection'}?`, cfg.seoDescription]);
  if (names.length) pairs.push([`What designs are in ${slug === 'all' ? 'the Christos.Fashion collection' : 'the ' + bare + (/(collection)/i.test(cfg.name) ? '' : ' collection')}?`, `${N} currently includes ${names.length} design${names.length === 1 ? '' : 's'}: ${list(names)}. The list comes from the live catalog, so it changes when a design is added or retired.`]);
  if (lo !== null) pairs.push([`How much ${slug === 'all' ? 'do Christos.Fashion shirts and hats' : 'does ' + bare + ' apparel'} cost?`, `${N} pieces start at ${money(lo)}. The exact price depends on the size and color chosen, and checkout checks it against the live catalog.`]);
  if (slug === 'therapy') pairs.push(['Is the Therapy Collection about mental health treatment?', 'No. The Therapy Collection is a set of Christian statement designs about faith, Scripture and prayer as sources of hope and encouragement. It is not medical or mental-health advice and not a substitute for professional care.']);
  if (products.length) pairs.push(['What sizes are available?', sizesAnswer(products)]);
  pairs.push(['Is shipping free?', 'Shipping within the United States is free on orders of $50 or more and a flat $5.99 below that. Items are printed to order, so most orders arrive in about 5–12 business days. Christos.Fashion currently ships to the United States only.']);
  return pairs;
}

// Grouped by range, from the live catalog: "XS–5XL: Built by Faith T-Shirt; …".
function sizesAnswer(products) {
  const list = a => a.join('; '); // one design has a comma in its name
  const groups = new Map();
  products.forEach(p => { const r = productFacts(p).sizeRange; if (r) groups.set(r, [...(groups.get(r) || []), p.cleanTitle]); });
  const one = groups.get('One size');
  groups.delete('One size');
  const parts = [...groups].map(([range, names]) => `${range}: ${list(names)}.`);
  if (one) parts.push(`One size with an adjustable closure: ${list(one)}.`);
  return `${parts.join(' ')} Inch measurements are on the product pages where our print partner publishes them.`;
}

// Side-by-side facts, so shoppers (and anything reading the page for them) can
// compare designs without opening each one. Every cell is live catalog data.
function compareHtml(cfg, products) {
  if (products.length < 2) return '';
  const rows = products.map(p => {
    const f = productFacts(p), m = meaningFor(p.slug);
    const lo = Math.min(...p.variants.map(v => v.price));
    const colors = f.colors.length > 2 ? `${f.colors.length} colors` : f.colors.join(', ').replace(/ \/ /g, '/');
    return `<tr><th scope="row"><a href="${esc(p.productUrl)}">${esc(p.cleanTitle)}</a></th>${[f.fabric, f.fit, f.sizeRange, colors, m && m.ref, money(lo)].map(c => `<td>${esc(c || 'See product page')}</td>`).join('')}</tr>`;
  }).join('');
  const noun = products.every(p => p.category === 'hats') ? 'hats' : products.every(p => p.category === 'shirts') ? 'shirts' : 'designs';
  return `<section class="section section-tight" id="compare" aria-labelledby="compare-title"><div class="container"><div class="section-head-row"><div><p class="eyebrow">Side by Side</p><h2 id="compare-title" class="h-display">Compare the <em>${noun}.</em></h2></div></div><div class="compare-scroll" tabindex="0" role="region" aria-labelledby="compare-title"><table class="size-chart compare-table"><caption>Fabric, fit, sizes, colors and starting price for each of our ${products.length} ${esc(cfg.name === 'Shop All' ? '' : noun === 'designs' ? '' : 'Christian ')}${noun}</caption><thead><tr>${['Design', 'Fabric', 'Fit', 'Sizes', 'Colors', 'Verse behind it', 'From'].map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></div></section>`;
}

function heroArt(slug, products) {
  const arts = [];
  products.forEach(p => { const m = meaningFor(p.slug); if (m && !arts.includes(m.art)) arts.push(m.art); });
  if (!arts.length) return '';
  return `<div class="coll-art" aria-hidden="true">${arts.slice(0, 2).map(a => `<img src="${a}" alt="" width="180" height="180" decoding="async">`).join('')}</div>`;
}

function render(cfg, slug, products, robots, { ordersOpen = true } = {}) {
  const canonical = cfg.canonical || `${L.SITE}/collections/${slug}`;
  const prices = products.flatMap(p => p.variants.map(v => v.price));
  const lo = prices.length ? Math.min(...prices) : 0;
  const cards = products.length
    ? products.map((p, i) => L.productCard(p, i, 'h2')).join('')
    : `<div class="collection-empty" style="grid-column:1/-1;text-align:center;padding:48px 0"><p class="eyebrow">Coming Into Focus</p><h2 class="h-sub">This collection is being restocked.</h2><p style="color:var(--cream-60);margin:10px 0 20px">New designs land here as soon as they’re live.</p><a href="/shop.html" class="btn btn-primary">Browse all products</a></div>`;
  const faqPairs = buildCollectionFaq(cfg, slug, products, ordersOpen);
  const meanings = [];
  products.forEach(p => { const m = meaningFor(p.slug); if (m && !meanings.includes(m)) meanings.push(m); });

  const graph = [
    L.organizationNode(),
    L.websiteNode(),
    {
      '@type': 'CollectionPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: cfg.seoTitle,
      description: cfg.seoDescription,
      isPartOf: { '@id': `${L.SITE}/#website` },
      about: { '@type': 'Thing', name: slug === 'all' ? 'Christian apparel' : cfg.name },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: products.length,
        itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${L.SITE}${p.productUrl}`, name: p.cleanTitle, ...(p.image ? { image: p.image } : {}) })),
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${L.SITE}/` },
        ...(slug === 'all' ? [{ '@type': 'ListItem', position: 2, name: 'Shop', item: canonical }]
          : [{ '@type': 'ListItem', position: 2, name: 'Shop', item: `${L.SITE}/shop.html` }, { '@type': 'ListItem', position: 3, name: cfg.name, item: canonical }]),
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      url: canonical,
      isPartOf: { '@id': `${L.SITE}/#website` },
      mainEntity: faqPairs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  const filters = FILTERS.map(([key, href, label]) => `<a class="filter-pill${key === slug ? ' is-active' : ''}" href="${href}"${key === slug ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('');
  const faqHtml = `<section class="section section-tight" id="collection-faq" aria-labelledby="collection-faq-heading"><div class="container container-narrow"><div class="section-header" style="text-align:center;margin-bottom:32px"><p class="eyebrow">Common Questions</p><h2 id="collection-faq-heading" class="h-display" style="margin-inline:auto">${esc(cfg.crumb)}, <em>answered.</em></h2></div><div class="faq-list" role="list">${faqPairs.map(([q, a]) => `<div class="faq-item" role="listitem"><button class="faq-q" aria-expanded="false"><span>${esc(q)}</span><svg class="faq-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button><div class="faq-a"><div class="faq-a-inner">${esc(a)}</div></div></div>`).join('')}</div></div></section>`;
  const meaningHtml = meanings.length ? `<section class="section section-tight" aria-labelledby="meaning-title"><div class="container"><div class="section-head-row"><div><p class="eyebrow">The Meaning Behind the Message</p><h2 id="meaning-title" class="h-display">Know what <em>you’re wearing.</em></h2></div><a class="link-arrow" href="/guides/">All guides <span aria-hidden="true">→</span></a></div><div class="meaning-strip">${meanings.map(m => `<a class="meaning-link" href="${m.guide}"><img src="${m.art}" alt="" width="56" height="56" loading="lazy" decoding="async"><span><strong>${esc(m.name)}</strong><small>${esc(m.ref)} · read the meaning</small></span></a>`).join('')}</div></div></section>` : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(cfg.seoTitle)}</title>
<meta name="description" content="${esc(cfg.seoDescription)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="${esc(robots)}">
${L.headAssets()}
${L.socialMeta({ title: cfg.seoTitle, description: cfg.seoDescription, url: canonical })}
${L.jsonLd(graph)}
<script src="/js/analytics.js" defer></script>
</head>
<body class="page-collection v3">
${L.header(slug === 'all' ? 'shop' : 'collections')}
<main id="main-content">
<header class="coll-hero"><div class="container coll-hero-inner">
  <div>
    <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span>${slug === 'all' ? '<span aria-current="page">Shop</span>' : `<a href="/shop.html">Shop</a><span aria-hidden="true">/</span><span aria-current="page">${esc(cfg.crumb)}</span>`}</nav>
    <p class="eyebrow" style="margin-top:18px">${esc(cfg.eyebrow)}</p>
    <h1>${cfg.title}</h1>
    <p class="coll-hero-lede">${cfg.intro}</p>
    <div class="coll-stats"><span class="coll-stat"><strong>${products.length}</strong> design${products.length === 1 ? '' : 's'}</span>${products.length ? `<span class="coll-stat">From <strong>${money(lo)}</strong></span>` : ''}<span class="coll-stat"><strong>Free</strong> US shipping $50+</span><span class="coll-stat">Printed to order</span></div>
    ${ordersOpen ? '' : '<p class="orders-note"><strong>Orders open soon.</strong> Checkout isn’t open yet. Browse now, and your bag will be saved on this device for when it is.</p>'}
  </div>
  ${heroArt(slug, products)}
</div></header>
<div class="filter-bar"><div class="container filter-bar-inner"><nav class="filter-pills" aria-label="Collections">${filters}</nav><label class="sr-only" for="sort">Sort products</label><select id="sort" class="sort-select"><option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></select></div></div>
<section class="section-tight" style="padding-top:0" aria-label="${esc(cfg.name)} products"><div class="container">
  <div class="grid-meta"><span>${products.length} result${products.length === 1 ? '' : 's'}</span><span>Tap ♥ to save for later</span></div>
  <div class="product-grid grid-v3" id="collection-grid" data-list-name="${esc(cfg.name)}">${cards}</div>
</div></section>
${compareHtml(cfg, products)}
${meaningHtml}
${faqHtml}
<section class="scripture-band scripture-band-burgundy" aria-label="Scripture"><div class="container"><blockquote>“For I am not ashamed of the gospel of Christ: for it is the power of God unto salvation to every one that believeth.”</blockquote><cite>Romans 1:16 (KJV)</cite></div></section>
</main>
${L.footer(`${cfg.name} — footer`)}
<script src="/script.js" defer></script>
<script type="module">
import '/js/site.js';
const grid = document.getElementById('collection-grid');
const cards = Array.from(grid.querySelectorAll('.product-card'));
document.getElementById('sort')?.addEventListener('change', e => {
  const v = e.target.value;
  const sorted = v === 'featured' ? cards : cards.slice().sort((a, b) => (Number(a.dataset.price) - Number(b.dataset.price)) * (v === 'price-asc' ? 1 : -1));
  sorted.forEach(c => grid.appendChild(c));
});
// List views are tracked once by engage.js, including when analytics config is delayed.
</script>
</body></html>`;
}

function simplePage(title, eyebrow, heading, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} — Christos.Fashion</title><meta name="robots" content="noindex, follow">${L.headAssets()}</head><body class="v3">${L.header('collections')}<main id="main-content" class="section"><div class="container container-narrow" style="text-align:center"><p class="eyebrow">${esc(eyebrow)}</p><h1 class="h-display" style="margin-inline:auto">${heading}</h1><p style="color:var(--cream-60);margin:16px auto 28px">${body}</p><a class="btn btn-primary" href="/shop.html">Shop all products</a></div></main>${L.footer('404 — footer')}<script src="/script.js" defer></script><script type="module" src="/js/site.js"></script></body></html>`;
}
function response(statusCode, body, robots) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': statusCode === 200 ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' : 'no-store',
      'X-Robots-Tag': robots,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
    body,
  };
}

module.exports.COLLECTIONS = COLLECTIONS;
module.exports.MEANINGS = MEANINGS;
