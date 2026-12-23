// ============================================================
// CHRISTOS.FASHION — Cart Module (v6)
// Persists to localStorage (key unchanged: cf_cart_v1, so existing
// carts survive the redesign). Renders the slide-out drawer with a
// free-shipping progress bar and one honest "close the gap" suggestion.
//
// Events dispatched on window:
//   cf:cart-change  { count, subtotal }
//   cf:cart-add     { item, before, after, unlockedFreeShipping }
// js/engage.js listens for these to run the add-to-cart celebration.
// ============================================================

import { cdn } from './product-card.js';

const CART_KEY = 'cf_cart_v1';
export const FREE_SHIPPING_CENTS = 5000;
export const FLAT_SHIPPING_CENTS = 599;
// Most of one variant per order. The server rejects more, so the bag must not
// promise it. Bigger orders go through the group quote form.
export const MAX_QTY = 10;

function loadCart() {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY));
    return Array.isArray(v) ? v.map(i => ({ ...i, quantity: Math.min(MAX_QTY, i.quantity) })) : [];
  }
  catch { return []; }
}
function saveCart(items) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch { /* storage full or blocked */ }
}
function subtotalOf(items) { return items.reduce((n, i) => n + i.price * i.quantity, 0); }
export function gaItems(items) {
  return items.map(i => ({ item_id: i.productId, item_name: i.title, item_variant: i.variantTitle, price: i.price / 100, quantity: i.quantity }));
}

export const Cart = {
  items() { return loadCart(); },
  count() { return loadCart().reduce((n, i) => n + i.quantity, 0); },

  // opts.silent: don't auto-open the drawer (the caller animates first)
  add(item, opts = {}) {
    const items = loadCart();
    const before = subtotalOf(items);
    const qty = item.quantity ?? 1;
    const idx = items.findIndex(i => i.productId === item.productId && i.variantId === item.variantId);
    if (idx >= 0) items[idx].quantity = Math.min(MAX_QTY, items[idx].quantity + qty);
    else items.push({ ...item, quantity: qty });
    saveCart(items);
    const after = subtotalOf(items);
    window.cfTrack?.('add_to_cart', { currency: 'USD', value: (item.price * qty) / 100, items: [{ item_id: item.productId, item_name: item.title, item_variant: item.variantTitle, price: item.price / 100, quantity: qty }] });
    CartUI.sync();
    window.dispatchEvent(new CustomEvent('cf:cart-add', { detail: { item, before, after, unlockedFreeShipping: before < FREE_SHIPPING_CENTS && after >= FREE_SHIPPING_CENTS, source: opts.source || null } }));
    if (!opts.silent) CartUI.open();
  },

  remove(productId, variantId) {
    const before = loadCart();
    const removed = before.find(i => i.productId === productId && i.variantId === variantId);
    saveCart(before.filter(i => !(i.productId === productId && i.variantId === variantId)));
    if (removed) window.cfTrack?.('remove_from_cart', { currency: 'USD', value: (removed.price * removed.quantity) / 100, items: gaItems([removed]) });
    CartUI.sync();
  },

  updateQty(productId, variantId, qty) {
    const items = loadCart().map(i => (i.productId === productId && i.variantId === variantId ? { ...i, quantity: Math.max(0, Math.min(MAX_QTY, qty)) } : i)).filter(i => i.quantity > 0);
    saveCart(items);
    CartUI.sync();
  },

  clear() { saveCart([]); CartUI.sync(); },
  subtotalCents() { return subtotalOf(loadCart()); },
};

// Lazily-fetched catalog for the "close the gap" suggestion. Shared with
// any page script that already fetched it via window.__cfProducts.
let catalogPromise = null;
export function getCatalog() {
  if (window.__cfProducts) return Promise.resolve(window.__cfProducts);
  if (!catalogPromise) {
    catalogPromise = fetch('/api/get-products')
      .then(r => (r.ok ? r.json() : []))
      .then(p => { if (Array.isArray(p)) window.__cfProducts = p; return Array.isArray(p) ? p : []; })
      .catch(() => []);
  }
  return catalogPromise;
}

export const CartUI = {
  init() {
    if (document.getElementById('cart-drawer')) return;
    document.body.insertAdjacentHTML('beforeend', `
      <div id="cart-overlay" class="cart-overlay" aria-hidden="true"></div>
      <aside id="cart-drawer" class="cart-drawer" aria-label="Shopping cart" role="dialog" aria-modal="true" tabindex="-1">
        <div class="cart-drawer-header">
          <h2 class="cart-drawer-title">Your Bag <span class="cart-drawer-count" data-cart-count-text></span></h2>
          <button id="cart-close" class="cart-close" type="button" aria-label="Close cart">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="ship-meter" id="ship-meter" hidden>
          <p class="ship-meter-text" id="ship-meter-text" aria-live="polite"></p>
          <div class="ship-meter-track"><span class="ship-meter-fill" id="ship-meter-fill"></span></div>
        </div>
        <div id="cart-items" class="cart-items"></div>
        <div id="cart-upsell" class="cart-upsell" hidden></div>
        <div id="cart-footer" class="cart-footer" style="display:none">
          <div class="cart-subtotal"><span>Subtotal</span><strong id="cart-subtotal-amount"></strong></div>
          <p class="cart-shipping-note" id="cart-shipping-note"></p>
          <a href="/checkout.html" class="btn btn-primary cart-checkout-btn">Secure Checkout <span aria-hidden="true">→</span></a>
          <p class="cart-assure">🔒 Stripe-secured · Made to order · Ships in the US</p>
        </div>
      </aside>`);

    document.getElementById('cart-close').addEventListener('click', () => CartUI.close());
    document.getElementById('cart-overlay').addEventListener('click', () => CartUI.close());
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('cart-drawer')?.classList.contains('open')) CartUI.close(); });
    document.querySelectorAll('[data-cart-toggle]').forEach(btn => btn.addEventListener('click', () => CartUI.toggle()));
    // Keep tabs in sync when the cart changes in another tab.
    window.addEventListener('storage', e => { if (e.key === CART_KEY) CartUI.sync(); });
    this.sync();
  },

  open() {
    const items = Cart.items();
    if (items.length) window.cfTrack?.('view_cart', { currency: 'USD', value: Cart.subtotalCents() / 100, items: gaItems(items) });
    const d = document.getElementById('cart-drawer');
    this._lastFocus = document.activeElement;
    d?.classList.add('open');
    document.getElementById('cart-overlay')?.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => d?.focus({ preventScroll: true }), 50);
  },

  close() {
    document.getElementById('cart-drawer')?.classList.remove('open');
    document.getElementById('cart-overlay')?.classList.remove('open');
    document.body.style.overflow = '';
    if (this._lastFocus && this._lastFocus.focus) this._lastFocus.focus({ preventScroll: true });
  },

  toggle() {
    document.getElementById('cart-drawer')?.classList.contains('open') ? this.close() : this.open();
  },

  sync() {
    const items = Cart.items();
    const count = items.reduce((n, i) => n + i.quantity, 0);
    const subtotal = subtotalOf(items);
    document.querySelectorAll('[data-cart-count]').forEach(el => {
      el.textContent = count;
      el.style.display = count > 0 ? 'flex' : 'none';
    });
    document.querySelectorAll('[data-cart-count-text]').forEach(el => { el.textContent = count ? `(${count})` : ''; });
    window.dispatchEvent(new CustomEvent('cf:cart-change', { detail: { count, subtotal } }));

    const itemsEl = document.getElementById('cart-items');
    const footerEl = document.getElementById('cart-footer');
    if (!itemsEl) return;
    renderMeter(subtotal, count);

    if (items.length === 0) {
      itemsEl.innerHTML = `
        <div class="cart-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" width="48" height="48" aria-hidden="true"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 016 0"/></svg>
          <p class="cart-empty-title">Your bag is empty.</p>
          <p class="cart-empty-sub">Find a message worth carrying.</p>
          <a href="/shop.html" class="btn btn-primary btn-sm">Shop the Collection</a>
          <a href="/collections/therapy" class="btn btn-outline btn-sm">The Therapy Collection</a>
        </div>`;
      if (footerEl) footerEl.style.display = 'none';
      const up = document.getElementById('cart-upsell'); if (up) up.hidden = true;
      return;
    }

    itemsEl.innerHTML = items.map(item => `
      <div class="cart-item" data-pid="${esc(item.productId)}" data-vid="${esc(item.variantId)}">
        <div class="cart-item-img">${item.image ? `<img src="${esc(cdn(item.image, 160))}" data-src="${esc(item.image)}" onerror="this.onerror=null;this.src=this.dataset.src" alt="" loading="lazy" width="72" height="72"/>` : '<div class="cart-item-img-placeholder"></div>'}</div>
        <div class="cart-item-details">
          <p class="cart-item-name">${esc(item.title)}</p>
          <p class="cart-item-variant">${esc(item.variantTitle)}</p>
          <div class="cart-item-row">
            <div class="cart-qty-control">
              <button class="cart-qty-btn" type="button" data-action="dec" aria-label="Decrease quantity of ${esc(item.title)}">−</button>
              <span class="cart-qty-value" aria-live="polite">${item.quantity}</span>
              <button class="cart-qty-btn" type="button" data-action="inc" aria-label="Increase quantity of ${esc(item.title)}"${item.quantity >= MAX_QTY ? ' disabled' : ''}>+</button>
            </div>
            <span class="cart-item-price">${formatPrice(item.price * item.quantity)}</span>
          </div>
          ${item.quantity >= MAX_QTY ? `<p class="cart-item-variant">Limit ${MAX_QTY} each. <a href="/contact.html?topic=wholesale">Ordering for a group?</a></p>` : ''}
        </div>
        <button class="cart-remove-btn" type="button" aria-label="Remove ${esc(item.title)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>`).join('');

    itemsEl.querySelectorAll('.cart-item').forEach(el => {
      const pid = el.dataset.pid;
      const vid = parseInt(el.dataset.vid, 10);
      el.querySelector('.cart-remove-btn')?.addEventListener('click', () => Cart.remove(pid, vid));
      el.querySelectorAll('.cart-qty-btn').forEach(btn => btn.addEventListener('click', () => {
        const item = Cart.items().find(i => i.productId === pid && i.variantId === vid);
        if (!item) return;
        Cart.updateQty(pid, vid, item.quantity + (btn.dataset.action === 'inc' ? 1 : -1));
      }));
    });

    if (footerEl) {
      footerEl.style.display = 'block';
      const sub = document.getElementById('cart-subtotal-amount');
      if (sub) sub.textContent = formatPrice(subtotal);
      const note = document.getElementById('cart-shipping-note');
      if (note) note.textContent = subtotal >= FREE_SHIPPING_CENTS
        ? 'Shipping: FREE (US).'
        : `Shipping: ${formatPrice(FLAT_SHIPPING_CENTS)} flat (US) — free at ${formatPrice(FREE_SHIPPING_CENTS)}.`;
    }
    renderUpsell(items, subtotal);
  },
};

function renderMeter(subtotal, count) {
  const meter = document.getElementById('ship-meter');
  if (!meter) return;
  meter.hidden = count === 0;
  const pct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_CENTS) * 100));
  const fill = document.getElementById('ship-meter-fill');
  const text = document.getElementById('ship-meter-text');
  meter.classList.toggle('is-unlocked', subtotal >= FREE_SHIPPING_CENTS);
  if (fill) fill.style.width = pct + '%';
  if (text) text.innerHTML = subtotal >= FREE_SHIPPING_CENTS
    ? '<strong>You unlocked free US shipping.</strong> ✦'
    : `You’re <strong>${formatPrice(FREE_SHIPPING_CENTS - subtotal)}</strong> away from <strong>free shipping</strong>.`;
}

// One suggestion, only when it helps the shopper: the item (not already in
// the bag) whose starting price best closes the free-shipping gap.
function renderUpsell(items, subtotal) {
  const box = document.getElementById('cart-upsell');
  if (!box) return;
  if (subtotal >= FREE_SHIPPING_CENTS || !items.length) { box.hidden = true; return; }
  const gap = FREE_SHIPPING_CENTS - subtotal;
  getCatalog().then(products => {
    const inBag = new Set(items.map(i => i.productId));
    const pool = products.filter(p => !inBag.has(p.id) && p.variants && p.variants.some(v => v.inStock !== false))
      .map(p => ({ p, lo: Math.min(...p.variants.filter(v => v.inStock !== false).map(v => v.price)) }));
    if (!pool.length) { box.hidden = true; return; }
    const closers = pool.filter(x => x.lo >= gap).sort((a, b) => a.lo - b.lo);
    const pick = closers[0] || pool.sort((a, b) => b.lo - a.lo)[0];
    const p = pick.p;
    const title = String(p.cleanTitle || p.title).split(' | ')[0];
    const closes = pick.lo >= gap;
    box.hidden = false;
    box.innerHTML = `<p class="cart-upsell-label">${closes ? 'Add this & ship free' : 'Pairs well with your bag'}</p>
      <div class="cart-upsell-card">
        ${p.image ? `<img src="${esc(cdn(p.image, 120))}" data-src="${esc(p.image)}" onerror="this.onerror=null;this.src=this.dataset.src" alt="" width="56" height="56" loading="lazy">` : ''}
        <div><a href="${esc(p.productUrl)}">${esc(title)}</a><span>${p.variants.length > 1 ? 'From ' : ''}${formatPrice(pick.lo)}</span></div>
        <button type="button" class="btn btn-sm btn-outline" data-quick-add="${esc(p.id)}">Add</button>
      </div>`;
  });
}

function formatPrice(cents) { return `$${(cents / 100).toFixed(2)}`; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => CartUI.init());
else CartUI.init();
