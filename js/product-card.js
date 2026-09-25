// ============================================================
// CHRISTOS.FASHION — Product card (client twin of
// netlify/lib/layout.js → productCard). Keep the two in step.
// ============================================================
const HEART = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 5.6a5 5 0 00-7.1 0L12 7.3l-1.7-1.7a5 5 0 00-7.1 7.1L12 21.5l8.8-8.8a5 5 0 000-7.1z"/></svg>';

export function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export function money(c) { return '$' + (Number(c || 0) / 100).toFixed(2); }
const PRINTIFY = /^https:\/\/images-api\.printify\.com\//;
export function cdn(url, w) { return url && PRINTIFY.test(url) ? `/.netlify/images?url=${encodeURIComponent(url)}&w=${w}&fm=webp&q=78` : url; }
const CARD_SIZES = '(max-width: 900px) 46vw, (max-width: 1100px) 30vw, 290px';
function imgAttrs(url) {
  if (!url) return '';
  if (!PRINTIFY.test(url)) return `src="${esc(url)}"`;
  return `src="${esc(cdn(url, 700))}" srcset="${esc(cdn(url, 400) + ' 400w, ' + cdn(url, 700) + ' 700w')}" sizes="${CARD_SIZES}" data-src="${esc(url)}" onerror="this.onerror=null;this.removeAttribute('srcset');this.src=this.dataset.src"`;
}
export function cleanTitle(t) { return String(t || '').split(' | ')[0].trim(); }

function swatches(p) {
  const g = (p.options || []).find(o => /color/i.test(o.type || '') || /color/i.test(o.name || ''));
  if (!g || g.values.length < 2) return '';
  const dots = g.values.slice(0, 6).map(v => `<span class="swatch-dot" style="--sw:${esc((v.colors && v.colors[0]) || '#888')}" title="${esc(v.title)}"></span>`).join('');
  const more = g.values.length > 6 ? `<span class="swatch-more">+${g.values.length - 6}</span>` : '';
  return `<div class="card-swatches" aria-label="${g.values.length} colors">${dots}${more}</div>`;
}
function badge(p) {
  const c = p.collections || [];
  if (c.includes('therapy')) return '<span class="card-badge">Therapy</span>';
  if (c.includes('faith-over-fear')) return '<span class="card-badge card-badge-hot">Signature</span>';
  if (c.includes('jesus-saves')) return '<span class="card-badge">Icon</span>';
  return '';
}

export function productCard(p, i, headingTag) {
  const h = headingTag || 'h3';
  const title = p.cleanTitle || cleanTitle(p.title);
  const lo = Math.min(...p.variants.map(v => v.price));
  const multi = p.variants.length > 1;
  const url = p.productUrl || '/shop.html';
  const img2 = p.images && p.images[1] ? `<img class="card-img-alt" ${imgAttrs(p.images[1])} alt="" loading="lazy" decoding="async" width="600" height="600" aria-hidden="true">` : '';
  return `<article class="product-card card-v3" data-product-id="${esc(p.id)}" data-category="${esc(p.category)}" data-price="${lo}" data-collections="${esc((p.collections || []).join(' '))}" style="--i:${i}">
  <a class="product-card-main-link" href="${esc(url)}">
    <div class="product-img-wrap">${p.image ? `<img ${imgAttrs(p.image)} alt="${esc(title)} — Christian ${p.category === 'hats' ? 'hat' : 'apparel'} by Christos.Fashion" loading="lazy" decoding="async" width="600" height="600">` : ''}${img2}${badge(p)}</div>
    <div class="product-info">
      <${h} class="product-name">${esc(title)}</${h}>
      ${swatches(p)}
      <p class="product-price">${multi ? '<span class="from">From</span> ' : ''}${money(lo)}</p>
    </div>
  </a>
  <button class="card-heart" type="button" data-save="${esc(p.id)}" data-save-title="${esc(title)}" data-save-url="${esc(url)}" data-save-img="${esc(p.image || '')}" data-save-price="${lo}" aria-pressed="false" aria-label="Save ${esc(title)}">${HEART}</button>
  <button class="card-add" type="button" data-quick-add="${esc(p.id)}" aria-label="${multi ? 'Quick add' : 'Add to cart'} ${esc(title)}">${multi ? 'Quick add' : 'Add to cart'}<span aria-hidden="true">+</span></button>
</article>`;
}
