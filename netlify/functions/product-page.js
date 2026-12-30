const { fetchCatalog, findProduct, publicProduct, stripHtml } = require('../lib/catalog');
const L = require('../lib/layout');
const { meaningFor } = require('../lib/meanings');
const { isPreview, acceptsOrders } = require('../lib/runtime');
const { sizeChartFor } = require('../lib/size-charts');
const { descriptionParts, optionGroup, optionValues, productFacts } = require('../lib/facts');

// Resolve the slug from the query string OR the request path.
//
// The netlify.toml rewrite (/products/* -> product-page?slug=:splat) does not
// reliably populate queryStringParameters.slug in production — verified live:
// /.netlify/functions/product-page?slug=X returned 200 while /products/X
// returned 404. Reading the path as a fallback makes the function correct
// regardless of how the rewrite behaves.
function resolveSlug(event, prefix) {
  const q = event.queryStringParameters && event.queryStringParameters.slug;
  if (q) return safeDecode(q);
  const path = event.path || (event.rawUrl ? new URL(event.rawUrl).pathname : '');
  const m = path.match(new RegExp('/' + prefix + '/([^?]+?)/?$'));
  return m ? safeDecode(m[1]) : '';
}
// A malformed escape (/products/%ZZ) is a bad link, not a server error.
function safeDecode(v) { try { return decodeURIComponent(v); } catch { return String(v); } }

exports.handler = async (event) => {
  const page = await handle(event);
  if (isPreview(event) && page.headers) page.headers['X-Robots-Tag'] = 'noindex, nofollow';
  return page;
};

async function handle(event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
    return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: 'Method not allowed' };
  }

  const slug = resolveSlug(event, 'products');
  try {
    const products = await fetchCatalog(process.env);
    const product = findProduct(products, slug);
    if (!product) return htmlResponse(404, notFoundPage(), 'noindex, follow');

    // One URL per product. Legacy and partial slugs (/products/jesus-saves,
    // /products/built-by-faith, old titles) 301 to the canonical
    // /products/<slug>--<id>, so link equity consolidates on one URL instead
    // of being split across near-duplicates.
    const canonicalPath = product.productUrl.replace(/^\/products\//, '');
    const requested = String(slug || '').replace(/^\/+|\/+$/g, '');
    const variantQ = event.queryStringParameters && event.queryStringParameters.variant;
    if (requested && requested !== canonicalPath) {
      const loc = product.productUrl + (variantQ ? `?variant=${encodeURIComponent(variantQ)}` : '');
      return { statusCode: 301, headers: { Location: loc, 'Cache-Control': 'public, max-age=3600' }, body: '' };
    }

    // -1 marks a ?variant= that is not a number, so the page can say the
    // option is gone instead of silently showing something else.
    const variantId = variantQ ? (Number(variantQ) || -1) : 0;
    return htmlResponse(200, renderProductPage(product, variantId, products, { ordersOpen: acceptsOrders(event) }), 'index, follow, max-image-preview:large, max-snippet:-1');
  } catch (err) {
    console.error('product-page error:', err.message);
    return htmlResponse(503, errorPage(), 'noindex, nofollow');
  }
}

const esc = L.esc;
const money = L.money;
function jsonSafe(value) { return JSON.stringify(value).replace(/</g, '\\u003c').replace(/-->/g, '--\\>'); }
function cleanDescription(text) {
  const plain = stripHtml(text);
  return plain || 'Premium Christian apparel designed to help believers wear their faith boldly and carry a meaningful message into everyday life.';
}
function productStory(title) {
  const t = String(title || '').toLowerCase();
  if (t.includes('faith over fear')) return 'A reminder for the moment anxiety gets loud: faith doesn’t require the absence of fear — it decides who gets the final word.';
  if (t.includes('jesus saves')) return 'Two words. The center of the Gospel. A simple message that can turn an ordinary moment into a conversation about hope.';
  if (t.includes('scripture is my therapy')) return 'A wearable reminder to return to God’s Word for truth, perspective, comfort and hope when life feels heavy.';
  if (t.includes('prayer is my therapy')) return 'Bring the conversation to God: the pressure, the gratitude, the questions, the fear, and the next step.';
  if (t.includes('built by faith')) return 'For people whose story was shaped by trust in God — one step, setback, prayer and breakthrough at a time.';
  if (t.includes('pray') && t.includes('work')) return 'Prayer before the pressure. Work with purpose. Repeat. Faith and discipline in the same sentence.';
  if (t.includes('work hard')) return 'Ambition in the right order: God first, then give the work everything you’ve got.';
  if (t.includes('thought it was over')) return 'For the chapters that looked finished until God opened another door. Wear the testimony before you know who needs to read it.';
  return 'More than decoration — a design built to carry a message, a visible reminder of faith that travels wherever you do.';
}
function audienceGender(title) {
  const t = String(title || '').toLowerCase();
  return /women|woman|female|ladies/.test(t) ? 'female' : /\bmen\b|\bmale\b/.test(t) ? 'male' : 'unisex';
}
function variantAttr(product, variant, kind) {
  const g = optionGroup(product, kind);
  if (!g) return null;
  const v = g.values.find(val => variant.options.includes(val.id));
  return v ? v.title : null;
}

// Builds the Q&A pairs for one product. Sizes, colours, price and category
// come from the live Printify catalog; shipping and returns answers mirror
// shipping.html and returns.html so the site never contradicts itself. No
// ratings, review counts, stock numbers or delivery promises are fabricated.
function buildProductFaq(p, { colors, sizes, lo, hi, meaning, care = [], chart = null }) {
  const t = p.cleanTitle;
  const isHat = p.category === 'hats';
  const list = arr => arr.length > 1 ? arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1] : (arr[0] || '');
  const pairs = [];
  if (meaning) pairs.push([`What does “${meaning.name}” mean?`, `${meaning.summary} The verse behind it: “${meaning.verse}” (${meaning.ref}, KJV).`]);
  const oneSize = (sizes.length === 1 && /^(one[\s-]?size|adjustable)$/i.test(sizes[0])) || (sizes.length === 0 && isHat);
  if (oneSize) {
    pairs.push([`What size is the ${t}?`, `The ${t} is one size, designed to fit most adults.${isHat ? ' It has an adjustable closure at the back.' : ''}`]);
  } else if (sizes.length) {
    pairs.push([`What sizes does the ${t} come in?`, `The ${t} is available in ${list(sizes)}. Because each item is printed to order, check the size before ordering — made-to-order items aren’t exchanged for size preference.`]);
    if (chart) pairs.push([`How does the ${t} fit?`, `${chart.fit} Laid flat, a size ${chart.rows[Math.floor((chart.rows.length - 1) / 2)].size} measures about ${inches(chart.rows[Math.floor((chart.rows.length - 1) / 2)].width)} across the chest and ${inches(chart.rows[Math.floor((chart.rows.length - 1) / 2)].length)} long. The full chart is under Size & fit.`]);
  }
  if (colors.length) {
    pairs.push([`What colors does the ${t} come in?`, `The ${t} comes in ${list(colors)}. Color availability reflects the live catalog and can change if a colorway sells out at the print provider.`]);
  }
  pairs.push([`How much does the ${t} cost?`, lo === hi
    ? `The ${t} is ${money(lo)}. Checkout checks the price against the live catalog, so you’re charged exactly what’s shown.`
    : `The ${t} starts at ${money(lo)} and goes up to ${money(hi)} depending on size and color. Checkout checks the price against the live catalog, so you’re charged what the page shows.`]);
  // The supplier's own care label wins. General advice is only a fallback.
  pairs.push([`How should I wash the ${t}?`, care.length
    ? `Care instructions from our print partner: ${care.join('; ')}.${isHat ? ' Reshape a washed cap by hand and let it air dry.' : ' Washing inside out helps protect the print.'}`
    : isHat
    ? `Spot clean the ${t} with cool water and a mild detergent, then let it air dry. Skip the washing machine and dryer, which can distort a structured cap.`
    : `Machine wash the ${t} cold and inside out with like colors, then tumble dry low. Don’t iron directly on the print — washing inside out keeps the design sharp.`]);
  pairs.push([`How long does the ${t} take to arrive?`, `It’s printed to order: production usually takes 2–7 business days and US transit another 3–5 business days, so most orders arrive in about 5–12 business days. Shipping is free on US orders of $50 or more and a flat $5.99 below that.`]);
  pairs.push([`Can I return the ${t}?`, `Because the ${t} is printed on demand, change-of-mind returns aren’t accepted. If it arrives damaged, defective, misprinted or incorrect, email freddie@wavysites.com within 30 days of delivery with your order ID and a photo and it will be made right.`]);
  if (p.collections.includes('therapy')) {
    pairs.push(['Is the Therapy Collection about mental health treatment?', `No. The ${t} is part of a set of Christian statement designs about faith, Scripture and prayer as sources of hope. It is not medical or mental-health advice and not a substitute for professional care.`]);
  }
  return pairs;
}

function inches(n) { return `${Number(n)}″`; }
function sizeChartHtml(p, chart) {
  return `<table class="size-chart"><caption>${esc(p.cleanTitle)} measurements in inches, laid flat</caption><thead><tr><th scope="col">Size</th><th scope="col">Chest width</th><th scope="col">Length</th></tr></thead><tbody>${chart.rows.map(r => `<tr><th scope="row">${esc(r.size)}</th><td>${r.width}</td><td>${r.length}</td></tr>`).join('')}</tbody></table><p class="label-hint">From our print partner’s size guide. Allow about ${inches(chart.tolerance)} either way.</p>`;
}

// The questions a shopper asks first, answered in one place in plain HTML.
// Rows the live listing doesn't state are left out.
function factsHtml(p, facts, { lo, hi, meaning }) {
  const rows = [
    ['Fabric', facts.fabric],
    ['Fit', facts.fit],
    ['Sizes', facts.sizes.length > 1 ? facts.sizes.join(', ') : facts.sizeRange],
    [facts.colors.length > 1 ? 'Colors' : 'Color', facts.colors.join(', ')],
    ['Price', lo === hi ? money(lo) : `${money(lo)} to ${money(hi)}, by ${facts.colors.length > 1 ? 'size and color' : 'size'}`],
    ['Verse behind it', meaning ? `${meaning.ref} (KJV)` : null],
    ['Made', 'Printed to order in 2–7 business days'],
    ['US shipping', `${money(L.FLAT_SHIPPING_CENTS)}, or free on orders of $${L.FREE_SHIPPING_CENTS / 100}+; 3–5 business days in transit`],
  ].filter(([, v]) => v);
  return `<table class="size-chart fact-table"><caption>${esc(p.cleanTitle)} at a glance</caption><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`;
}

function productSchema(p, { canonical, desc, colors, sizes, gender, meaning, material, ordersOpen }) {
  const images = p.images && p.images.length ? p.images : (p.image ? [p.image] : []);
  const category = p.category === 'hats' ? 'Apparel & Accessories > Clothing Accessories > Hats' : 'Apparel & Accessories > Clothing > Shirts & Tops';
  const offerFor = v => ({
    '@type': 'Offer',
    url: `${canonical}?variant=${v.id}`,
    priceCurrency: 'USD',
    price: (v.price / 100).toFixed(2),
    itemCondition: 'https://schema.org/NewCondition',
    // Never InStock while checkout is closed: the offer could not be bought.
    availability: ordersOpen && v.inStock !== false ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    seller: { '@id': `${L.SITE}/#organization` },
    shippingDetails: L.shippingDetailsNode(),
    hasMerchantReturnPolicy: { '@id': `${L.SITE}/#return-policy` },
  });
  const base = {
    brand: { '@type': 'Brand', name: 'Christos.Fashion' },
    audience: { '@type': 'PeopleAudience', suggestedGender: gender },
    category,
    ...(material ? { material } : {}),
  };

  // Multi-variant products are published as a ProductGroup with one Product
  // per variant (Google's product-variant structured data), so each size /
  // color can surface with its own price and availability.
  if (p.variants.length > 1) {
    const variesBy = [];
    if (colors.length > 1) variesBy.push('https://schema.org/color');
    if (sizes.length > 1) variesBy.push('https://schema.org/size');
    return {
      '@type': 'ProductGroup',
      '@id': `${canonical}#product`,
      name: p.cleanTitle,
      description: desc,
      url: canonical,
      image: images,
      productGroupID: p.id,
      ...base,
      ...(variesBy.length ? { variesBy } : {}),
      ...(meaning ? { subjectOf: { '@type': 'CreativeWork', name: `${meaning.name} — meaning and Bible verse`, url: `${L.SITE}${meaning.guide}` } } : {}),
      hasVariant: p.variants.map(v => {
        const color = variantAttr(p, v, 'color');
        const size = variantAttr(p, v, 'size');
        return {
          '@type': 'Product',
          name: `${p.cleanTitle}${color || size ? ' — ' + [color, size].filter(Boolean).join(' / ') : ''}`,
          sku: v.sku || String(v.id),
          ...(v.image ? { image: v.image } : {}),
          ...(color ? { color } : {}),
          ...(size ? { size } : {}),
          ...(material ? { material } : {}),
          offers: offerFor(v),
        };
      }),
    };
  }
  const v = p.variants[0];
  return {
    '@type': 'Product',
    '@id': `${canonical}#product`,
    name: p.cleanTitle,
    description: desc,
    url: canonical,
    image: images,
    sku: v.sku || String(v.id),
    ...base,
    ...(colors.length ? { color: colors[0] } : {}),
    ...(sizes.length ? { size: sizes[0] } : {}),
    offers: offerFor(v),
  };
}

function renderProductPage(p, selectedVariantId, allProducts, { ordersOpen = true } = {}) {
  const prices = p.variants.map(v => v.price);
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const selectedVariant = p.variants.find(v => Number(v.id) === Number(selectedVariantId)) || null;
  const inStock = p.variants.some(v => v.inStock !== false);
  const canonical = `${L.SITE}${p.productUrl}`;
  const desc = p.seoDescription;
  const facts = productFacts(p);
  const { colors, sizes } = facts;
  const gender = audienceGender(p.cleanTitle);
  const meaning = meaningFor(p.slug);
  const kind = p.category === 'hats' ? 'Christian Hat' : 'Christian T-Shirt';
  const fullTitle = `${p.cleanTitle} — ${kind} | Christos.Fashion`;
  const title = fullTitle.length <= 65 ? fullTitle : `${p.cleanTitle} | Christos.Fashion`;
  const parts = descriptionParts(p.description);
  const chart = sizeChartFor(p, sizes);
  const faqPairs = buildProductFaq(p, { colors, sizes, lo, hi, meaning, care: parts.care, chart });
  const imageList = (selectedVariant?.images?.length ? selectedVariant.images : p.images && p.images.length ? p.images : [p.image]).filter(Boolean);
  const primaryImage = imageList[0] || null;
  const soldOut = selectedVariant ? selectedVariant.inStock === false : !inStock;
  const selectedColor = selectedVariant ? variantAttr(p, selectedVariant, 'color') : null;
  const imageNote = !selectedVariant ? (colors.length > 1 ? 'Supplier product mockups. Choose a color to see it.' : 'Supplier product mockups.')
    : selectedVariant.image ? 'Supplier product mockups.'
    : `No supplier mockup for ${selectedColor || 'this option'} yet. The image shows the design on another color.`;
  const hint = selectedVariantId && !selectedVariant ? 'That option is no longer offered. Please choose from the current options.'
    : selectedVariant && soldOut ? 'This combination is currently unavailable — try another.' : '';
  const isTherapy = p.collections.includes('therapy');
  const collectionCrumb = isTherapy ? ['The Therapy Collection', '/collections/therapy']
    : p.collections.includes('faith-over-fear') ? ['Faith Over Fear', '/collections/faith-over-fear']
    : p.category === 'hats' ? ['Christian Hats', '/collections/christian-hats'] : ['Christian Shirts', '/collections/christian-shirts'];

  const graph = [
    L.organizationNode(),
    L.websiteNode(),
    productSchema(p, { canonical, desc, colors, sizes, gender, meaning, material: facts.material, ordersOpen }),
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${L.SITE}/` },
        { '@type': 'ListItem', position: 2, name: collectionCrumb[0], item: `${L.SITE}${collectionCrumb[1]}` },
        { '@type': 'ListItem', position: 3, name: p.cleanTitle, item: canonical },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      url: canonical,
      isPartOf: { '@id': `${L.SITE}/#website` },
      about: { '@id': `${canonical}#product` },
      mainEntity: faqPairs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  const slides = imageList.slice(0, 6).map((src, i) => `<figure class="pdp-slide"><img ${L.imgAttrs(src, [480, 800, 1100], '(max-width: 900px) 100vw, 640px')} alt="${esc(p.cleanTitle)}${selectedColor && selectedVariant.image ? ` in ${esc(selectedColor)}` : ''}${i ? ` — view ${i + 1}` : ` — ${kind.toLowerCase()} by Christos.Fashion`}" width="800" height="800" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></figure>`).join('');
  const thumbs = imageList.length > 1 ? `<div class="pdp-thumbs">${imageList.slice(0, 6).map((src, i) => `<button class="pdp-thumb${i === 0 ? ' active' : ''}" type="button" data-slide="${i}" aria-label="Show image ${i + 1}"><img ${L.imgAttrs(src, [160], '76px')} alt="" width="76" height="76" loading="lazy" decoding="async"></button>`).join('')}</div><div class="pdp-dots" aria-hidden="true">${imageList.slice(0, 6).map((_, i) => `<span class="${i === 0 ? 'active' : ''}"></span>`).join('')}</div>` : '';

  const faqHtml = `<section class="section section-tight" id="product-faq" aria-labelledby="product-faq-heading"><div class="container container-narrow"><div class="section-header" style="text-align:center;margin-bottom:32px"><p class="eyebrow">Before You Buy</p><h2 id="product-faq-heading" class="h-display" style="margin-inline:auto">Questions, <em>answered.</em></h2></div><div class="faq-list" role="list">${faqPairs.map(([q, a]) => `<div class="faq-item" role="listitem"><button class="faq-q" aria-expanded="false"><span>${esc(q)}</span><svg class="faq-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button><div class="faq-a"><div class="faq-a-inner">${esc(a)}</div></div></div>`).join('')}</div></div></section>`;

  const meaningHtml = meaning ? `<section class="section section-tight" aria-labelledby="meaning-heading"><div class="container"><div class="pdp-meaning"><img src="${meaning.art}" alt="${esc(meaning.name)} design artwork" width="220" height="220" loading="lazy" decoding="async"><div><p class="eyebrow">The Meaning Behind the Message</p><h2 id="meaning-heading" class="h-sub">${esc(meaning.name)}</h2><blockquote>“${esc(meaning.verse)}”</blockquote><cite>${esc(meaning.ref)} (KJV)</cite><p>${esc(meaning.summary)}</p><p style="margin-top:14px"><a class="link-arrow" href="${meaning.guide}">Read the full meaning <span aria-hidden="true">→</span></a></p></div></div></div></section>` : '';

  const related = (allProducts || []).filter(x => x.id !== p.id)
    .sort((a, b) => (b.category === p.category) - (a.category === p.category)).slice(0, 4);
  const relatedHtml = related.length ? `<section class="section section-tight" aria-labelledby="related-heading"><div class="container"><div class="section-head-row"><div><p class="eyebrow">Complete the Look</p><h2 id="related-heading" class="h-display">Pairs well <em>with this.</em></h2></div><a class="link-arrow" href="/shop.html">Shop all <span aria-hidden="true">→</span></a></div><div class="product-grid grid-v3" data-list-name="Related">${related.map((r, i) => L.productCard(r, i + 4, 'h3')).join('')}</div></div></section>` : '';

  const detailsList = parts.bullets.length ? `<ul>${parts.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : '';
  const sizeLine = sizes.length ? (sizes.length === 1 ? esc(sizes[0]) : `${esc(sizes[0])}–${esc(sizes[sizes.length - 1])}`) : '';
  const btnLabel = selectedVariant && soldOut ? 'Out of stock' : selectedVariant ? `Add to bag — ${money(selectedVariant.price)}` : (p.variants.length === 1 ? `Add to bag — ${money(lo)}` : (inStock ? 'Select options' : 'Currently unavailable'));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
${L.headAssets()}
${L.socialMeta({ title: `${p.cleanTitle} — Christos.Fashion`, description: desc, url: canonical, image: primaryImage, type: 'product' })}
<meta property="product:price:amount" content="${((selectedVariant?.price ?? lo) / 100).toFixed(2)}"><meta property="product:price:currency" content="USD"><meta property="product:availability" content="${ordersOpen && (selectedVariant ? selectedVariant.inStock !== false : inStock) ? 'in stock' : 'out of stock'}"><meta property="product:brand" content="Christos.Fashion"><meta property="product:condition" content="new">
${primaryImage ? `<link rel="preload" as="image" href="${esc(L.cdn(primaryImage, 1100))}" imagesrcset="${esc([480, 800, 1100].map(w => L.cdn(primaryImage, w) + ' ' + w + 'w').join(', '))}" imagesizes="(max-width: 900px) 100vw, 640px" fetchpriority="high">` : ''}
${L.jsonLd(graph)}
<script src="/js/analytics.js" defer></script>
</head>
<body class="page-product v3">
${L.header('shop')}
<main id="main-content">
<section class="pdp"><div class="container">
<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="${collectionCrumb[1]}">${esc(collectionCrumb[0])}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(p.cleanTitle)}</span></nav>
<div class="pdp-grid">
  <div class="pdp-gallery"><div class="pdp-slides" id="pdp-slides" tabindex="0" aria-label="Product images">${slides}</div>${thumbs}<p id="pdp-image-note" class="label-hint">${esc(imageNote)}</p></div>
  <div class="pdp-info" id="pdp-info">
    <p class="eyebrow">${isTherapy ? 'The Therapy Collection' : esc(collectionCrumb[0])}</p>
    <h1>${esc(p.cleanTitle)}</h1>
    <div class="pdp-price-row"><span class="pdp-price" id="pdp-price">${selectedVariant ? money(selectedVariant.price) : (lo === hi ? money(lo) : `From ${money(lo)}`)}</span><span class="pdp-chip">Free US shipping $50+</span></div>
    <p class="pdp-lede">${esc(productStory(p.cleanTitle))}</p>
    ${p.variants.length > 1 ? '<div class="pdp-options" id="pdp-options" aria-label="Choose options"></div>' : ''}
    <p class="pdp-hint" id="pdp-hint" role="status" aria-live="polite">${esc(hint)}</p>
    <div class="pdp-cta" id="pdp-cta">
      <button id="product-add" class="btn btn-primary btn-lg btn-shine" type="button" ${soldOut ? 'disabled' : ''}>${esc(btnLabel)}</button>
      <button class="pdp-save" type="button" data-save="${esc(p.id)}" data-save-title="${esc(p.cleanTitle)}" data-save-url="${esc(p.productUrl)}" data-save-img="${esc(p.image || '')}" data-save-price="${lo}" aria-pressed="false" aria-label="Save ${esc(p.cleanTitle)}">${L.ICONS.heart}</button>
    </div>
    ${ordersOpen ? '' : '<p class="orders-note"><strong>Orders open soon.</strong> Checkout isn’t open yet. Add this to your bag and it will be saved on this device for when it is.</p>'}
    <div class="pdp-meter" id="pdp-meter" aria-live="polite"></div>
    <div class="pdp-eta"><span aria-hidden="true">📦</span><span><strong>Printed to order for you.</strong> Ships in 2–7 business days; most US orders arrive in about 5–12 business days.</span></div>
    <div class="pdp-trust"><span>🔒 Stripe-secure checkout</span><span>🚚 Free US shipping $50+</span><span>✦ ${sizeLine ? `Sizes ${sizeLine}` : 'Made to order'}</span><span>↺ Misprints made right (30 days)</span></div>
    <div class="pdp-details">
      <details open><summary>Details</summary><div class="pdp-details-body">${parts.paras.map(x => `<p>${esc(x)}</p>`).join('') || `<p>${esc(cleanDescription(p.description))}</p>`}${detailsList}${factsHtml(p, facts, { lo, hi, meaning })}</div></details>
      <details><summary>Size &amp; fit</summary><div class="pdp-details-body"><p>${sizes.length > 1 ? `Available in ${esc(sizes.join(', '))}.` : (p.category === 'hats' ? 'One size with an adjustable closure — designed to fit most adults.' : 'One size, designed to fit most adults.')}</p>${chart ? `<p>${esc(chart.fit)}</p>${sizeChartHtml(p, chart)}` : ''}${sizes.length > 1 ? `<p><strong>Not sure?</strong> Lay a tee that fits you well flat and measure straight across the chest (armpit to armpit) and from the top of the shoulder to the hem. ${chart ? 'Match those two numbers to the chart, or email them to' : 'Email those two numbers to'} <a href="mailto:freddie@wavysites.com?subject=${encodeURIComponent('Sizing help: ' + p.cleanTitle)}">freddie@wavysites.com</a> and we’ll help you pick before you order.</p>` : ''}<p>Each piece is printed to order, so size changes aren’t possible once production starts.</p></div></details>
      <details><summary>Care</summary><div class="pdp-details-body">${parts.care.length ? `<ul>${parts.care.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : `<p>${p.category === 'hats' ? 'Spot clean with cool water and mild detergent; air dry. Avoid the washer and dryer.' : 'Machine wash cold, inside out, with like colors. Tumble dry low. Don’t iron directly on the print.'}</p>`}</div></details>
      <details><summary>Shipping &amp; replacements</summary><div class="pdp-details-body"><p>US only. $5.99 flat under $50, free on $50+. Damaged, defective or misprinted items are made right when reported within 30 days of delivery. <a href="/shipping.html">Shipping policy</a> · <a href="/returns.html">Replacement policy</a></p></div></details>
    </div>
    <div class="pdp-share"><span>Know someone who needs this message?</span><button type="button" id="pdp-share">Share</button></div>
  </div>
</div></div></section>
${meaningHtml}
${faqHtml}
${relatedHtml}
<section class="section section-tight recent-section" data-recent-section hidden aria-labelledby="recent-title"><div class="container"><p class="eyebrow">Recently Viewed</p><h2 id="recent-title" class="h-sub">Still thinking it over?</h2><div class="recent-row" data-recently-viewed data-exclude="${esc(p.id)}"></div></div></section>
</main>
<div class="pdp-sticky" id="pdp-sticky" aria-hidden="true"><div class="pdp-sticky-title">${esc(p.cleanTitle)}<small id="pdp-sticky-price">${selectedVariant ? money(selectedVariant.price) : lo === hi ? money(lo) : `From ${money(lo)}`}</small></div><button type="button" class="btn btn-primary btn-sm" id="pdp-sticky-btn" tabindex="-1">${p.variants.length > 1 && !selectedVariant ? 'Choose options' : 'Add to bag'}</button></div>
${L.footer('Product page — footer')}
<script id="product-data" type="application/json">${jsonSafe({ ...publicProduct(p), description: undefined, descriptionText: undefined })}</script>
<script>window.__cfSelectedVariant=${selectedVariant ? Number(selectedVariant.id) : 0};</script>
<script src="/script.js" defer></script>
<script type="module" src="/js/pdp.js"></script>
</body></html>`;
}

function shell(title, eyebrow, heading, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} — Christos.Fashion</title><meta name="robots" content="noindex, follow">${L.headAssets()}</head><body class="v3">${L.header('shop')}<main id="main-content" class="section"><div class="container container-narrow" style="text-align:center"><p class="eyebrow">${esc(eyebrow)}</p><h1 class="h-display" style="margin-inline:auto">${heading}</h1><p style="color:var(--cream-60);margin:16px auto 28px;max-width:52ch">${body}</p><a class="btn btn-primary" href="/shop.html">Shop the Collection</a></div></main>${L.footer('404 — footer')}<script src="/script.js" defer></script><script type="module" src="/js/site.js"></script></body></html>`;
}
function notFoundPage() { return shell('Product Not Found', 'Product Not Found', 'This design may have <em>moved.</em>', 'Browse the current Christos.Fashion collection of Christian shirts and hats.'); }
function errorPage() { return shell('Temporarily Unavailable', 'One Moment', 'We couldn’t load <em>this product.</em>', 'Please try again shortly or browse the collection.'); }
function htmlResponse(statusCode, body, robots) {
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

module.exports.renderProductPage = renderProductPage;
module.exports.buildProductFaq = buildProductFaq;
