// ============================================================
// CHRISTOS.FASHION — Shared site chrome (v6 "3.0")
//
// Single source of truth for the <head> essentials, header, mobile
// tab bar and footer. Used two ways:
//   1. Server-rendered pages (product-page.js, collection-page.js)
//      call these functions directly.
//   2. Static pages get the same markup injected between
//      <!-- cf:header --> / <!-- /cf:header --> and
//      <!-- cf:footer --> / <!-- /cf:footer --> markers by
//      `node tools/sync-layout.js`. Re-run it after editing this file.
//
// Every URL here is root-absolute so the markup works at any depth
// (/, /guides/*, /products/*, /collections/*).
// ============================================================

const SITE = 'https://christos.fashion';
const FREE_SHIPPING_CENTS = 5000;
const FLAT_SHIPPING_CENTS = 599;

const COLLECTION_LINKS = [
  ['/collections/therapy', 'The Therapy Collection', 'Scripture & prayer statement caps', '/assets/designs/scripture-is-my-therapy.webp'],
  ['/collections/faith-over-fear', 'Faith Over Fear', 'Choose what gets the final word', '/assets/designs/faith-over-fear-clean.webp'],
  ['/collections/jesus-saves', 'Jesus Saves', 'The Gospel in two words', '/assets/designs/jesus-saves-hat-clean.webp'],
  ['/collections/christian-shirts', 'Christian Shirts', 'Graphic tees, up to 5XL', '/assets/designs/built-by-faith-clean.webp'],
  ['/collections/christian-hats', 'Christian Hats', 'Truckers & embroidered caps', '/assets/designs/prayer-is-my-therapy.webp'],
];

const GUIDE_LINKS = [
  ['/guides/faith-over-fear-meaning.html', 'Faith Over Fear: Meaning & Verses'],
  ['/guides/jesus-saves-meaning.html', 'What “Jesus Saves” Means'],
  ['/guides/scripture-is-my-therapy-meaning.html', 'The Therapy Collection, Explained'],
  ['/guides/pray-work-repeat-meaning.html', 'Pray. Work. Repeat. — Faith at Work'],
  ['/guides/built-by-faith-meaning.html', 'What “Built by Faith” Means'],
  ['/guides/i-thought-it-was-over-meaning.html', '“God Had Other Plans,” Explained'],
  ['/guides/christian-gifts-for-men.html', 'Christian Gifts for Men'],
  ['/guides/what-is-christian-streetwear.html', 'What Is Christian Streetwear?'],
];

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ICONS = {
  bag: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 016 0"/></svg>',
  heart: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 5.6a5 5 0 00-7.1 0L12 7.3l-1.7-1.7a5 5 0 00-7.1 7.1L12 21.5l8.8-8.8a5 5 0 000-7.1z"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/></svg>',
  grid: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  book: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5z"/><path d="M4 19.5A2.5 2.5 0 006.5 22H20v-5"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  cross: '<svg viewBox="0 0 20 28" width="12" height="16" fill="currentColor" aria-hidden="true"><rect x="8" y="0" width="4" height="28"/><rect x="0" y="8" width="20" height="4"/></svg>',
};

// ── <head> essentials: fonts, favicons, manifest, stylesheet ──────
// Fonts are self-hosted (no Google Fonts round-trips; better LCP/INP and
// no third-party request before consent). Only the two faces used above
// the fold are preloaded.
function headAssets() {
  return [
    '<link rel="preload" href="/assets/fonts/inter-tight-var.woff2" as="font" type="font/woff2" crossorigin>',
    '<link rel="preload" href="/assets/fonts/instrument-serif.woff2" as="font" type="font/woff2" crossorigin>',
    '<link rel="stylesheet" href="/styles.css?v=6.4">',
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    '<link rel="icon" href="/assets/brand/favicon-32.png" type="image/png" sizes="32x32">',
    '<link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    '<meta name="theme-color" content="#0b0a09">',
  ].join('\n');
}

// Social meta. `image` defaults to the branded 1200×630 card.
function socialMeta({ title, description, url, image, type }) {
  const img = image || `${SITE}/assets/brand/og-default-v2.jpg`;
  return [
    `<meta property="og:type" content="${esc(type || 'website')}">`,
    `<meta property="og:site_name" content="Christos.Fashion">`,
    `<meta property="og:locale" content="en_US">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    !image ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : '',
    `<meta property="og:image:alt" content="${esc(title)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
  ].filter(Boolean).join('\n');
}

// ── Header ────────────────────────────────────────────────────────
// `active` is one of: home, shop, collections, guides, about, faq, contact
function header(active) {
  const a = key => (key === active ? ' is-active" aria-current="page' : '');
  const ddItems = COLLECTION_LINKS.map(([href, name, blurb, img]) =>
    `<a class="nav-dd-item" href="${href}"><img src="${img}" alt="" width="44" height="44" loading="lazy" decoding="async"><span><strong>${esc(name)}</strong><small>${esc(blurb)}</small></span></a>`
  ).join('');
  const drawerCollections = COLLECTION_LINKS.map(([href, name]) => `<a class="nav-drawer-sub" href="${href}">${esc(name)}</a>`).join('');
  return `<a class="skip-link" href="#main-content">Skip to content</a>
<div class="announce" role="region" aria-label="Store announcements">
  <div class="announce-rotator">
    <p><strong>Free US shipping</strong> on orders $50+</p>
    <p><strong>Made to order</strong> — printed just for you</p>
    <p><strong>Secure checkout</strong> powered by Stripe</p>
    <p><strong>New:</strong> <a href="/collections/therapy">The Therapy Collection</a></p>
  </div>
</div>
<header class="nav nav-v3" id="nav" role="banner">
  <div class="nav-inner">
    <a class="nav-brand" href="/" aria-label="Christos.Fashion — Home"><img class="nav-logo" src="/assets/brand/logo-72.webp" srcset="/assets/brand/logo-72.webp 1x, /assets/brand/logo-144.webp 2x" width="104" height="72" alt="Christos.Fashion"></a>
    <nav class="nav-primary" aria-label="Primary">
      <a class="nav-link${a('shop')}" href="/shop.html">Shop</a>
      <div class="nav-dd">
        <button class="nav-link nav-dd-btn${active === 'collections' ? ' is-active' : ''}" type="button" aria-expanded="false" aria-controls="nav-dd-collections">Collections ${ICONS.chevron}</button>
        <div class="nav-dd-panel" id="nav-dd-collections">${ddItems}<a class="nav-dd-all" href="/shop.html">Shop everything →</a></div>
      </div>
      <a class="nav-link${a('guides')}" href="/guides/">Guides</a>
      <a class="nav-link${a('about')}" href="/about.html">About</a>
      <a class="nav-link${a('faq')}" href="/faq.html">FAQ</a>
    </nav>
    <div class="nav-actions">
      <button class="nav-icon-btn" type="button" data-saved-toggle aria-label="Saved items">${ICONS.heart}<span class="nav-count" data-saved-count hidden>0</span></button>
      <button class="nav-icon-btn nav-cart-btn" type="button" data-cart-toggle aria-label="Open cart">${ICONS.bag}<span class="cart-badge" data-cart-count style="display:none">0</span></button>
      <button class="nav-hamburger" id="hamburger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav-drawer"><span></span><span></span><span></span></button>
    </div>
  </div>
  <div class="scroll-progress" aria-hidden="true"><span></span></div>
</header>
<nav class="nav-drawer" id="nav-drawer" aria-label="Mobile navigation">
  <a class="nav-drawer-link" href="/">Home</a>
  <a class="nav-drawer-link" href="/shop.html">Shop All</a>
  <p class="nav-drawer-label">Collections</p>
  ${drawerCollections}
  <a class="nav-drawer-link" href="/guides/">Guides</a>
  <a class="nav-drawer-link" href="/about.html">About</a>
  <a class="nav-drawer-link" href="/faq.html">FAQ</a>
  <a class="nav-drawer-link" href="/contact.html">Contact</a>
  <p class="nav-drawer-verse">“Let your light shine before others.” <cite>Matthew 5:16</cite></p>
</nav>
<nav class="tabbar" aria-label="Quick navigation">
  <a href="/" class="tabbar-item${a('home')}">${ICONS.home}<span>Home</span></a>
  <a href="/shop.html" class="tabbar-item${a('shop')}">${ICONS.grid}<span>Shop</span></a>
  <a href="/guides/" class="tabbar-item${a('guides')}">${ICONS.book}<span>Guides</span></a>
  <button type="button" class="tabbar-item" data-saved-toggle>${ICONS.heart}<span>Saved</span><span class="nav-count" data-saved-count hidden>0</span></button>
  <button type="button" class="tabbar-item" data-cart-toggle>${ICONS.bag}<span>Cart</span><span class="cart-badge" data-cart-count style="display:none">0</span></button>
</nav>`;
}

// ── Footer ────────────────────────────────────────────────────────
function footer(source) {
  const col = (title, links) => `<div class="footer-col"><h2 class="footer-heading">${esc(title)}</h2><ul>${links.map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}</ul></div>`;
  return `<footer class="footer footer-v3" role="contentinfo">
  <div class="container">
    <div class="footer-cta">
      <div>
        <p class="eyebrow">Walk With Us</p>
        <h2 class="footer-cta-title">New drops, first. <span class="title-italic">Encouragement, always.</span></h2>
      </div>
      <form class="footer-form" name="newsletter" method="POST" data-netlify="true" netlify-honeypot="bot-field" aria-label="Footer email signup">
        <input type="hidden" name="form-name" value="newsletter">
        <input type="hidden" name="subject" value="New Christos.Fashion email signup">
        <input type="hidden" name="source" value="${esc(source || 'Footer')}">
        <input type="text" name="bot-field" style="display:none" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label for="footer-email" class="sr-only">Email address</label>
        <input type="email" id="footer-email" name="email" class="footer-input" placeholder="you@email.com" required autocomplete="email">
        <button type="submit" class="footer-submit">Join</button>
      </form>
    </div>
    <div class="footer-grid">
      <div class="footer-brand">
        <img src="/assets/brand/logo-144.webp" alt="Christos.Fashion" width="208" height="144" loading="lazy" decoding="async">
        <p>Christian apparel for believers who wear their faith boldly. <em>Christos</em> (Χριστός) is Greek for Christ — the Anointed One.</p>
        <div class="footer-social">
          <a aria-label="Christos.Fashion on Instagram" href="https://instagram.com/christos.fashion" rel="noopener" target="_blank"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1112.63 8 4 4 0 0116 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg></a>
          <a aria-label="Christos.Fashion on TikTok" href="https://tiktok.com/@christos.fashion" rel="noopener" target="_blank"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.5a8.23 8.23 0 004.81 1.54V6.59a4.85 4.85 0 01-1.04.1z"/></svg></a>
          <a aria-label="Christos.Fashion on Facebook" href="https://facebook.com/christosfashion" rel="noopener" target="_blank"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z"/></svg></a>
        </div>
      </div>
      ${col('Shop', [['/shop.html', 'Shop All'], ...COLLECTION_LINKS.map(([h, n]) => [h, n])])}
      ${col('Guides', [['/guides/', 'All Guides'], ...GUIDE_LINKS.slice(0, 7)])}
      ${col('Help', [['/faq.html', 'FAQ'], ['/shipping.html', 'Shipping'], ['/returns.html', 'Returns & Replacements'], ['/contact.html', 'Contact'], ['/#prayer', 'Prayer Wall']])}
    </div>
    <div class="footer-scripture-bottom"><p>“He who began a good work in you will carry it to completion.”</p><cite>Philippians 1:6</cite></div>
    <div class="footer-bottom">
      <p class="footer-copy">© <span id="year">2026</span> Christos.Fashion · Prices in USD · Ships within the United States</p>
      <div class="footer-bottom-links"><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/shipping.html">Shipping</a><a href="/returns.html">Returns</a></div>
    </div>
  </div>
</footer>`;
}

// ── Organization node, shared by every page's JSON-LD graph ───────
function organizationNode() {
  return {
    '@type': ['Organization', 'OnlineStore'],
    '@id': `${SITE}/#organization`,
    name: 'Christos.Fashion',
    alternateName: ['Christos Fashion', 'Christ Clothing'],
    url: `${SITE}/`,
    logo: { '@type': 'ImageObject', url: `${SITE}/assets/brand/logo-144.png`, width: 208, height: 144 },
    image: `${SITE}/assets/brand/og-default-v2.jpg`,
    slogan: 'Wear Your Faith Boldly',
    description: 'Christos.Fashion is a US-based Christian apparel brand making made-to-order faith shirts and hats — including Faith Over Fear, Jesus Saves and the Therapy Collection — for believers who want to wear their faith in everyday life.',
    email: 'freddie@wavysites.com',
    foundingDate: '2025',
    areaServed: { '@type': 'Country', name: 'United States' },
    currenciesAccepted: 'USD',
    paymentAccepted: 'Credit Card, Debit Card',
    sameAs: ['https://instagram.com/christos.fashion', 'https://tiktok.com/@christos.fashion', 'https://facebook.com/christosfashion'],
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', email: 'freddie@wavysites.com', availableLanguage: 'English', areaServed: 'US' },
    knowsAbout: ['Christian apparel', 'Christian t-shirts', 'Christian hats', 'Christian streetwear', 'Faith Over Fear', 'Bible verse apparel', 'Print-on-demand apparel'],
    hasMerchantReturnPolicy: returnPolicyNode(),
  };
}

function returnPolicyNode() {
  return {
    '@type': 'MerchantReturnPolicy',
    '@id': `${SITE}/#return-policy`,
    applicableCountry: 'US',
    returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
    merchantReturnLink: `${SITE}/returns.html`,
  };
}

// Offer-level shipping details. A single item is always under the $50
// free-shipping threshold, so the per-offer rate is the flat $5.99; the
// threshold itself is published on /shipping.html. Handling 2–7 business
// days (print-on-demand production) + transit 3–5 business days, as
// stated on the shipping policy page.
function shippingDetailsNode() {
  return {
    '@type': 'OfferShippingDetails',
    shippingRate: { '@type': 'MonetaryAmount', value: (FLAT_SHIPPING_CENTS / 100).toFixed(2), currency: 'USD' },
    shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 7, unitCode: 'DAY' },
      transitTime: { '@type': 'QuantitativeValue', minValue: 3, maxValue: 5, unitCode: 'DAY' },
    },
  };
}

function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': `${SITE}/#website`,
    url: `${SITE}/`,
    name: 'Christos.Fashion',
    alternateName: 'Christos Fashion',
    inLanguage: 'en-US',
    publisher: { '@id': `${SITE}/#organization` },
  };
}

function jsonLd(graph) {
  const body = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })
    .replace(/</g, '\\u003c').replace(/-->/g, '--\\>');
  return `<script type="application/ld+json">${body}</script>`;
}


// ── Responsive remote images via Netlify Image CDN ─────────────────
// Printify mockups are ~1000px JPEGs; cards render at ~300px. Serve
// resized WebP through /.netlify/images (allow-listed in netlify.toml
// [images].remote_images). The original URL stays in data-src and an
// onerror handler falls back to it, so an Image CDN problem can never
// leave a broken image. Structured data / feeds keep original URLs.
function cdn(url, w) {
  if (!url || !/^https:\/\/images-api\.printify\.com\//.test(url)) return url;
  return `/.netlify/images?url=${encodeURIComponent(url)}&w=${w}&fm=webp&q=78`;
}
function imgAttrs(url, widths, sizes) {
  if (!url) return '';
  if (!/^https:\/\/images-api\.printify\.com\//.test(url)) return `src="${esc(url)}"`;
  const set = widths.map(w => `${cdn(url, w)} ${w}w`).join(', ');
  return `src="${esc(cdn(url, widths[widths.length - 1]))}" srcset="${esc(set)}" sizes="${esc(sizes)}" data-src="${esc(url)}" onerror="this.onerror=null;this.removeAttribute('srcset');this.src=this.dataset.src"`;
}
const CARD_SIZES = '(max-width: 900px) 46vw, (max-width: 1100px) 30vw, 290px';

// ── Product card (server-rendered twin of js/product-card.js) ─────
function money(cents) { return '$' + (Number(cents || 0) / 100).toFixed(2); }
function colorSwatches(p) {
  const g = (p.options || []).find(o => /color/i.test(o.type || '') || /color/i.test(o.name || ''));
  if (!g || g.values.length < 2) return '';
  const dots = g.values.slice(0, 6).map(v => `<span class="swatch-dot" style="--sw:${esc((v.colors && v.colors[0]) || '#888')}" title="${esc(v.title)}"></span>`).join('');
  const more = g.values.length > 6 ? `<span class="swatch-more">+${g.values.length - 6}</span>` : '';
  return `<div class="card-swatches" aria-label="${g.values.length} colors">${dots}${more}</div>`;
}
function badgeFor(p) {
  if ((p.collections || []).includes('therapy')) return '<span class="card-badge">Therapy</span>';
  if ((p.collections || []).includes('faith-over-fear')) return '<span class="card-badge card-badge-hot">Signature</span>';
  if ((p.collections || []).includes('jesus-saves')) return '<span class="card-badge">Icon</span>';
  return '';
}
function productCard(p, i, headingTag) {
  const h = headingTag || 'h3';
  const prices = p.variants.map(v => v.price);
  const lo = Math.min(...prices);
  const multi = p.variants.length > 1;
  const img2 = p.images && p.images[1] ? `<img class="card-img-alt" ${imgAttrs(p.images[1], [400, 700], CARD_SIZES)} alt="" loading="lazy" decoding="async" width="600" height="600" aria-hidden="true">` : '';
  return `<article class="product-card card-v3" data-product-id="${esc(p.id)}" data-category="${esc(p.category)}" data-price="${lo}" data-collections="${esc((p.collections || []).join(' '))}" style="--i:${i}">
  <a class="product-card-main-link" href="${esc(p.productUrl)}">
    <div class="product-img-wrap">${p.image ? `<img ${imgAttrs(p.image, [400, 700], CARD_SIZES)} alt="${esc(p.cleanTitle)} — Christian ${p.category === 'hats' ? 'hat' : 'apparel'} by Christos.Fashion" loading="${i < 4 ? 'eager' : 'lazy'}" decoding="async" width="600" height="600">` : ''}${img2}${badgeFor(p)}</div>
    <div class="product-info">
      <${h} class="product-name">${esc(p.cleanTitle)}</${h}>
      ${colorSwatches(p)}
      <p class="product-price">${multi ? '<span class="from">From</span> ' : ''}${money(lo)}</p>
    </div>
  </a>
  <button class="card-heart" type="button" data-save="${esc(p.id)}" data-save-title="${esc(p.cleanTitle)}" data-save-url="${esc(p.productUrl)}" data-save-img="${esc(p.image || '')}" data-save-price="${lo}" aria-pressed="false" aria-label="Save ${esc(p.cleanTitle)}">${ICONS.heart}</button>
  <button class="card-add" type="button" data-quick-add="${esc(p.id)}" aria-label="${multi ? 'Quick add' : 'Add to cart'} ${esc(p.cleanTitle)}">${multi ? 'Quick add' : 'Add to cart'}<span aria-hidden="true">+</span></button>
</article>`;
}

module.exports = {
  SITE, FREE_SHIPPING_CENTS, FLAT_SHIPPING_CENTS, COLLECTION_LINKS, GUIDE_LINKS, ICONS,
  esc, money, headAssets, socialMeta, header, footer, jsonLd,
  organizationNode, websiteNode, returnPolicyNode, shippingDetailsNode, productCard, cdn, imgAttrs,
};
