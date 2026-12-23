// ============================================================
// CHRISTOS.FASHION — Product detail page interactions (v6)
// Inline option picker, gallery, sticky add-to-bag, free-shipping
// nudge, recently viewed, share. Server renders everything first;
// this only enhances it.
// ============================================================
import './site.js';
import { Cart, FREE_SHIPPING_CENTS } from './cart.js';
import { mountVariantSelector } from './variant-picker.js';
import { addWithCelebration, recordView, toast } from './engage.js';
import { cdn, esc } from './product-card.js';

const product = JSON.parse(document.getElementById('product-data').textContent);
const fmt = c => '$' + (c / 100).toFixed(2);
const prices = product.variants.map(v => v.price);
const lo = Math.min(...prices), hi = Math.max(...prices);

const addBtn = document.getElementById('product-add');
const priceEl = document.getElementById('pdp-price');
const hintEl = document.getElementById('pdp-hint');
const stickyPrice = document.getElementById('pdp-sticky-price');
const stickyBtn = document.getElementById('pdp-sticky-btn');
const optionsEl = document.getElementById('pdp-options');

let current = product.variants.length === 1 ? product.variants[0] : null;

const slidesEl = document.getElementById('pdp-slides');
const noteEl = document.getElementById('pdp-image-note');
const colorGroup = product.options.find(o => /colou?r/i.test(`${o.type || ''} ${o.name || ''}`));
const colorName = v => colorGroup?.values.find(x => v.options.includes(x.id))?.title || '';
// What the server already painted, so the first paint never refetches images.
let shownKey = Array.from(slidesEl?.querySelectorAll('img') || []).map(i => i.dataset.src || i.getAttribute('src')).join('|');

function imgHtml(src, widths, sizes, extra) {
  const url = cdn(src, widths[widths.length - 1]);
  const set = url === src ? '' : ` srcset="${esc(widths.map(w => `${cdn(src, w)} ${w}w`).join(', '))}" sizes="${sizes}" data-src="${esc(src)}" onerror="this.onerror=null;this.removeAttribute('srcset');this.src=this.dataset.src"`;
  return `<img src="${esc(url)}"${set} ${extra} decoding="async">`;
}

// Shows the images that belong to `variant`. The whole gallery is swapped, so
// no slide or thumbnail is ever left showing a different color.
function showGallery(variant) {
  if (!slidesEl) return;
  const own = variant && variant.gallery >= 0 ? product.galleries[variant.gallery] : null;
  const list = (own || product.images || []).slice(0, 6);
  const color = variant ? colorName(variant) : '';
  if (noteEl) {
    noteEl.textContent = variant && !own ? `No supplier mockup for ${color || 'this option'} yet. The image shows the design on another color.`
      : !variant && colorGroup && colorGroup.values.length > 1 ? 'Supplier product mockups. Choose a color to see it.'
      : 'Supplier product mockups.';
  }
  const key = list.join('|');
  if (!list.length || key === shownKey) return;
  shownKey = key;
  const name = product.cleanTitle + (own && color ? ` in ${color}` : '');
  slidesEl.innerHTML = list.map((src, i) => `<figure class="pdp-slide">${imgHtml(src, [480, 800, 1100], '(max-width: 900px) 100vw, 640px', `alt="${esc(name)}${i ? ` — view ${i + 1}` : ''}" width="800" height="800"${i ? ' loading="lazy"' : ''}`)}</figure>`).join('');
  slidesEl.scrollLeft = 0;
  document.querySelectorAll('.pdp-thumbs, .pdp-dots').forEach(el => el.remove());
  if (list.length > 1) {
    slidesEl.insertAdjacentHTML('afterend', `<div class="pdp-thumbs">${list.map((src, i) => `<button class="pdp-thumb${i ? '' : ' active'}" type="button" data-slide="${i}" aria-label="Show image ${i + 1}">${imgHtml(src, [160], '76px', 'alt="" width="76" height="76" loading="lazy"')}</button>`).join('')}</div><div class="pdp-dots" aria-hidden="true">${list.map((_, i) => `<span class="${i ? '' : 'active'}"></span>`).join('')}</div>`);
  }
}

// The server may have rendered a hint about a stale ?variant= link; the first
// paint keeps it.
let painted = false;
function paint(variant, missing, shown) {
  current = variant;
  showGallery(shown);
  if (variant) {
    priceEl.textContent = fmt(variant.price);
    if (stickyPrice) stickyPrice.textContent = fmt(variant.price);
    if (variant.inStock === false) {
      addBtn.disabled = true; addBtn.textContent = 'Out of stock';
      hintEl.textContent = 'This combination is currently unavailable — try another.';
    } else {
      addBtn.disabled = false; addBtn.textContent = 'Add to bag — ' + fmt(variant.price);
      hintEl.textContent = '';
    }
    if (stickyBtn) { stickyBtn.disabled = variant.inStock === false; stickyBtn.textContent = stickyBtn.disabled ? 'Out of stock' : 'Add to bag'; }
    const url = new URL(location.href);
    url.searchParams.set('variant', variant.id);
    history.replaceState(null, '', url);
  } else {
    priceEl.textContent = lo === hi ? fmt(lo) : 'From ' + fmt(lo);
    addBtn.disabled = false;
    addBtn.textContent = missing && missing.length ? 'Select ' + missing.join(' & ') : 'Select options';
    if (painted) hintEl.textContent = '';
    if (stickyBtn) { stickyBtn.disabled = false; stickyBtn.textContent = 'Choose options'; }
  }
  paintMeter();
  painted = true;
}

const selector = optionsEl ? mountVariantSelector(optionsEl, product, paint, window.__cfSelectedVariant) : null;
if (!selector) paint(current, [], current);

function nudgeMissing() {
  const miss = selector ? selector.missing() : [];
  hintEl.textContent = miss.length ? 'Choose a ' + miss.join(' and a ') + ' first.' : 'That combination isn’t available — try another.';
  optionsEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  optionsEl?.classList.remove('shake'); void optionsEl?.offsetWidth; optionsEl?.classList.add('shake');
}

function add(sourceEl) {
  const v = current || (selector && selector.variant());
  if (!v) return nudgeMissing();
  if (v.inStock === false) return;
  addWithCelebration(product, v, sourceEl);
}
addBtn?.addEventListener('click', () => add(addBtn));
stickyBtn?.addEventListener('click', () => (current ? add(stickyBtn) : nudgeMissing()));

// Free-shipping nudge, computed from the bag + this selection.
function paintMeter() {
  const box = document.getElementById('pdp-meter');
  if (!box) return;
  const bag = Cart.subtotalCents();
  const price = current ? current.price : lo;
  if (bag >= FREE_SHIPPING_CENTS) { box.innerHTML = '✦ <strong>Your bag already ships free.</strong>'; return; }
  const after = bag + price;
  const pct = Math.min(100, Math.round((after / FREE_SHIPPING_CENTS) * 100));
  box.innerHTML = (after >= FREE_SHIPPING_CENTS
    ? '✦ Add this and <strong>your order ships free.</strong>'
    : `Add this and you’re <strong>${fmt(FREE_SHIPPING_CENTS - after)}</strong> from free shipping.`) +
    `<div class="ship-meter-track"><span class="ship-meter-fill" style="width:${pct}%"></span></div>`;
}
window.addEventListener('cf:cart-change', paintMeter);

// Gallery: thumbs ⇄ scroll-snap slides ⇄ dots. Delegated, because the slides
// are rebuilt whenever the chosen color changes.
document.querySelector('.pdp-gallery')?.addEventListener('click', e => {
  const t = e.target.closest('.pdp-thumb');
  if (t) slidesEl.scrollTo({ left: slidesEl.clientWidth * Number(t.dataset.slide), behavior: 'smooth' });
});
let st = null;
slidesEl?.addEventListener('scroll', () => {
  clearTimeout(st);
  st = setTimeout(() => {
    const i = Math.round(slidesEl.scrollLeft / slidesEl.clientWidth);
    document.querySelectorAll('.pdp-thumb').forEach((t, k) => t.classList.toggle('active', k === i));
    document.querySelectorAll('.pdp-dots span').forEach((d, k) => d.classList.toggle('active', k === i));
  }, 60);
}, { passive: true });

// Sticky add-to-bag once the main CTA scrolls away
const sticky = document.getElementById('pdp-sticky');
const cta = document.getElementById('pdp-cta');
if (sticky && cta && 'IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => {
    const show = !e.isIntersecting && e.boundingClientRect.top < 0;
    sticky.classList.toggle('show', show);
    sticky.setAttribute('aria-hidden', show ? 'false' : 'true');
    stickyBtn.tabIndex = show ? 0 : -1;
  }).observe(cta);
}

// Share
document.getElementById('pdp-share')?.addEventListener('click', async () => {
  const data = { title: product.cleanTitle + ' — Christos.Fashion', url: location.origin + product.productUrl };
  window.cfTrack?.('share', { method: navigator.share ? 'native' : 'copy', content_type: 'product', item_id: product.id });
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); toast('Link copied — pass it on.'); }
  } catch { /* dismissed */ }
});

recordView(product);

// Report the price the page actually opened with, including ?variant= landings.
const seen = current ? { price: current.price / 100, item_variant: current.title } : { price: lo / 100 };
const viewItem = () => window.cfTrack?.('view_item', { currency: 'USD', value: seen.price, items: [{ item_id: product.id, item_name: product.cleanTitle, item_category: product.category, quantity: 1, ...seen }] });
if (window.cfTrack) viewItem(); else window.addEventListener('cf-analytics-ready', viewItem, { once: true });
