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

function paint(variant, missing) {
  current = variant;
  const mainImage = document.querySelector('#pdp-slides img');
  const thumbImage = document.querySelector('.pdp-thumb img');
  const source = variant?.image || product.image;
  if (source && mainImage) {
    for (const img of [mainImage, thumbImage].filter(Boolean)) {
      img.removeAttribute('srcset');
      img.src = source;
    }
    const slider = document.getElementById('pdp-slides');
    if (slider) slider.scrollLeft = 0;
  }
  const imageNote = document.getElementById('pdp-image-note');
  if (imageNote) imageNote.textContent = variant && !variant.image ? 'Representative supplier mockup; selected color may differ.' : 'Supplier product mockups; other views may show different colors.';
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
    if (stickyBtn) stickyBtn.textContent = 'Add to bag';
    const url = new URL(location.href);
    url.searchParams.set('variant', variant.id);
    history.replaceState(null, '', url);
  } else {
    priceEl.textContent = lo === hi ? fmt(lo) : 'From ' + fmt(lo);
    addBtn.disabled = false;
    addBtn.textContent = missing && missing.length ? 'Select ' + missing.join(' & ') : 'Select options';
    hintEl.textContent = '';
    if (stickyBtn) stickyBtn.textContent = 'Choose options';
  }
  paintMeter();
}

const selector = optionsEl ? mountVariantSelector(optionsEl, product, paint, window.__cfSelectedVariant) : null;
if (!selector) paint(current, []);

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

// Gallery: thumbs ⇄ scroll-snap slides ⇄ dots
const slides = document.getElementById('pdp-slides');
const thumbs = Array.from(document.querySelectorAll('.pdp-thumb'));
const dots = Array.from(document.querySelectorAll('.pdp-dots span'));
thumbs.forEach(t => t.addEventListener('click', () => {
  const i = Number(t.dataset.slide);
  slides.scrollTo({ left: slides.clientWidth * i, behavior: 'smooth' });
}));
let st = null;
slides?.addEventListener('scroll', () => {
  clearTimeout(st);
  st = setTimeout(() => {
    const i = Math.round(slides.scrollLeft / slides.clientWidth);
    thumbs.forEach((t, k) => t.classList.toggle('active', k === i));
    dots.forEach((d, k) => d.classList.toggle('active', k === i));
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

const viewItem = () => window.cfTrack?.('view_item', { currency: 'USD', value: lo / 100, items: [{ item_id: product.id, item_name: product.cleanTitle, item_category: product.category, price: lo / 100, quantity: 1 }] });
if (window.cfTrack) viewItem(); else window.addEventListener('cf-analytics-ready', viewItem, { once: true });
