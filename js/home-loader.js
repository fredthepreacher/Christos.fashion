// ============================================================
// CHRISTOS.FASHION — Homepage product rendering (v6)
// Replaces the static fallback cards with live Printify products.
// The static fallback stays in the HTML so crawlers that don't run
// JavaScript (most AI answer engines) still see real product links.
// ============================================================
import './site.js';
import { productCard, cleanTitle, cdn } from './product-card.js';

// The women's Built by Faith tee stays in the shop, but the homepage
// leads with one of each message.
const FEATURED_EXCLUDE_IDS = ['6a432a94a19392bba5093566'];

function pickFeatured(products) {
  const pool = products.filter(p => !FEATURED_EXCLUDE_IDS.includes(p.id) && p.variants?.some(v => v.inStock !== false));
  const priority = ['6a7fa2ef91b63b6be306c5d8', '6a431946030b9049f40d7dc5', '6a432bd03382d356080636be', '6a432a36f59def74d40954f2'];
  const featured = priority.map(id => pool.find(p => p.id === id)).filter(Boolean);
  return [...featured, ...pool.filter(p => !featured.includes(p) && !(p.collections || []).includes('therapy'))].slice(0, 4);
}

function render(grid, list, name) {
  grid.innerHTML = list.map((p, i) => productCard(p, i)).join('');
  grid.dataset.listName = name;
  grid.setAttribute('aria-busy', 'false');
  window.CFEngage?.syncSaved();
}

function therapyState(kind, eyebrow, body) {
  const grid = document.getElementById('therapy-product-grid');
  if (!grid) return;
  grid.setAttribute('aria-busy', 'false');
  grid.innerHTML = `<div class="therapy-state" data-state="${kind}"><p class="eyebrow">${eyebrow}</p><p>${body}</p></div>`;
}

// Color tiles and the hat tile show the supplier's own mockups. A tile is only
// filled when the catalog ties an image to that exact color and it is in stock;
// otherwise it keeps the plain artwork already in the HTML.
function whenLoaded(src, done) { const i = new Image(); i.onload = () => done(src); i.src = src; }
function liveTiles(products) {
  const tee = products.find(p => p.id === '6a7fa2ef91b63b6be306c5d8');
  document.querySelectorAll('[data-live-color]').forEach(tile => {
    const color = tile.dataset.liveColor;
    const v = tee?.variants.find(x => x.image && x.inStock !== false && ['exact', 'color'].includes(x.imageMatch) && x.title.split(' / ').includes(color));
    if (!v) return;
    // Swap picture, label and link together, once the picture is there.
    whenLoaded(cdn(v.image, 700), src => {
      const img = tile.querySelector('img');
      img.src = src;
      img.alt = `Faith Over Fear tee in ${color}`;
      tile.querySelector('span').textContent = color;
      tile.href = `${tee.productUrl}?variant=${v.id}`;
    });
  });
  const hatImg = document.querySelector('[data-live-hat]');
  const cap = products.find(p => p.id === '6a74ff3f66dc31920b0a8001')?.variants.find(x => x.image && x.inStock !== false && x.imageMatch !== 'none');
  if (hatImg && cap) whenLoaded(cdn(cap.image, 700), src => { hatImg.src = src; });
}

fetch('/api/get-products')
  .then(res => (res.ok ? res.json() : Promise.reject(res.status)))
  .then(products => {
    if (!Array.isArray(products)) throw new Error('Bad products payload');
    window.__cfProducts = products;
    liveTiles(products);
    const featuredGrid = document.getElementById('featured-grid');
    if (featuredGrid) render(featuredGrid, pickFeatured(products), 'Homepage Featured');

    // The Therapy section only ever renders purchasable products.
    const therapyGrid = document.getElementById('therapy-product-grid');
    if (therapyGrid) {
      const therapy = products.filter(p => (p.collections || []).includes('therapy')).slice(0, 6);
      if (therapy.length) {
        render(therapyGrid, therapy, 'Therapy Collection');
        therapyGrid.dataset.count = String(therapy.length);
      } else {
        therapyState('empty', 'Back Soon', 'The Therapy Collection is being restocked. <a href="/shop.html">Browse everything else →</a>');
      }
    }
    const countEl = document.querySelector('[data-live-count]');
    if (countEl) countEl.textContent = String(products.length);
  })
  .catch(err => {
    // Keep the static fallback cards; just note the Therapy state.
    console.warn('Home products failed to load:', err);
    const tg = document.getElementById('therapy-product-grid');
    if (tg && !tg.querySelector('.product-card')) therapyState('error', 'Still Here', 'The live collection could not load just now. <a href="/collections/therapy">Open the Therapy Collection →</a>');
  });
