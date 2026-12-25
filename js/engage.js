// ============================================================
// CHRISTOS.FASHION — Engagement layer (v6 "3.0")
//
// Small, honest moments of delight. Nothing here invents scarcity,
// urgency, reviews or social proof — every message is true.
//
//   • Quick add from any grid ([data-quick-add]) + fly-to-bag,
//     badge bounce, haptic tick, toast
//   • Free-shipping unlock celebration (gold confetti)
//   • Saved items / wishlist ([data-save], [data-saved-toggle])
//   • Recently viewed ([data-recently-viewed])
//   • Daily verse reveal ([data-verse-card])
//   • "Find your message" quiz ([data-quiz])
//   • Scroll progress, collections dropdown
//
// Everything respects prefers-reduced-motion and fails silently when
// storage is blocked.
// ============================================================
import { Cart, CartUI, getCatalog } from './cart.js';
import { openVariantPicker } from './variant-picker.js';
import { cdn } from './product-card.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SAVED_KEY = 'cf_saved_v1';
const RECENT_KEY = 'cf_recent_v1';

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked */ } },
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = c => '$' + (Number(c || 0) / 100).toFixed(2);
const cleanTitle = t => String(t || '').split(' | ')[0].trim();

// ── Toasts ────────────────────────────────────────────────────────
let toastWrap = null;
export function toast(html, opts = {}) {
  if (!toastWrap) {
    toastWrap = document.createElement('div');
    toastWrap.className = 'toast-wrap';
    toastWrap.setAttribute('role', 'status');
    toastWrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastWrap);
  }
  const t = document.createElement('div');
  t.className = 'toast' + (opts.tone ? ' toast-' + opts.tone : '');
  t.innerHTML = html;
  toastWrap.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 400); }, opts.ms || 3200);
}

// ── Confetti (gold crosses + sparks), DOM-only, ~1.4s ─────────────
export function confetti(x, y, n = 34) {
  if (reduceMotion) return;
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  layer.setAttribute('aria-hidden', 'true');
  const cx = x ?? window.innerWidth / 2, cy = y ?? window.innerHeight / 3;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('span');
    p.className = 'confetti-bit' + (i % 5 === 0 ? ' is-cross' : '');
    const ang = (Math.PI * 2 * i) / n + Math.random() * 0.5;
    const dist = 90 + Math.random() * 160;
    p.style.left = cx + 'px'; p.style.top = cy + 'px';
    p.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    p.style.setProperty('--dy', Math.sin(ang) * dist - 60 + 'px');
    p.style.setProperty('--rot', (Math.random() * 540 - 270) + 'deg');
    p.style.setProperty('--hue', ['#F5DFA0', '#D4AF37', '#EBD07C', '#FFFFFF', '#A67C52'][i % 5]);
    p.style.animationDelay = (Math.random() * 0.08) + 's';
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1600);
}

// ── Fly-to-bag ────────────────────────────────────────────────────
function visibleCartTarget() {
  const targets = Array.from(document.querySelectorAll('[data-cart-toggle]'));
  return targets.find(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(el).visibility !== 'hidden'; });
}
function flyToBag(fromEl) {
  return new Promise(resolve => {
    const target = visibleCartTarget();
    const img = fromEl && (fromEl.closest('.product-card, .pdp, .cart-upsell-card')?.querySelector('img'));
    if (reduceMotion || !target || !img) return resolve();
    const a = img.getBoundingClientRect(), b = target.getBoundingClientRect();
    const ghost = img.cloneNode();
    ghost.removeAttribute('srcset'); ghost.className = 'fly-ghost'; ghost.alt = '';
    Object.assign(ghost.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
    document.body.appendChild(ghost);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const anim = ghost.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1, borderRadius: '16px' },
      { transform: `translate(${dx * 0.55}px,${dy * 0.35 - 80}px) scale(.45)`, opacity: .95, offset: .55 },
      { transform: `translate(${dx}px,${dy}px) scale(.08)`, opacity: .2, borderRadius: '50%' },
    ], { duration: 620, easing: 'cubic-bezier(.5,0,.3,1)' });
    anim.onfinish = () => { ghost.remove(); resolve(); };
  });
}
function bumpBadges() {
  document.querySelectorAll('[data-cart-count]').forEach(b => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); });
}

// Add a specific variant with the full celebration sequence.
export async function addWithCelebration(product, variant, sourceEl) {
  if (!variant || variant.inStock === false) { toast('That option is sold out right now.'); return; }
  const item = { productId: product.id, variantId: variant.id, title: cleanTitle(product.cleanTitle || product.title), variantTitle: variant.title, price: variant.price, image: variant.image || product.image, quantity: 1 };
  let detail = null;
  const onAdd = e => { detail = e.detail; };
  window.addEventListener('cf:cart-add', onAdd, { once: true });
  Cart.add(item, { silent: true });
  try { navigator.vibrate?.(12); } catch { /* unsupported */ }
  if (sourceEl) { sourceEl.classList.add('is-added'); setTimeout(() => sourceEl.classList.remove('is-added'), 1400); }
  await flyToBag(sourceEl);
  bumpBadges();
  if (detail && detail.unlockedFreeShipping) {
    const r = visibleCartTarget()?.getBoundingClientRect();
    confetti(r ? r.left + r.width / 2 : undefined, r ? r.top + r.height : undefined);
    toast('<strong>Free US shipping unlocked.</strong> Your order ships on us. ✦', { tone: 'gold', ms: 4200 });
  } else {
    const gap = 5000 - (detail ? detail.after : Cart.subtotalCents());
    toast(`<strong>Added to bag.</strong> ${gap > 0 ? `${fmt(gap)} from free shipping.` : 'Free shipping applied.'} <button type="button" class="toast-link" data-cart-toggle-inline>View bag</button>`);
  }
  // Open the drawer on larger screens where it doesn't hide the page the
  // shopper is browsing mid-scroll; on phones the toast + badge are enough.
  if (window.innerWidth >= 900) setTimeout(() => CartUI.open(), 180);
}

// ── Quick add delegation (any grid, the cart upsell, etc.) ────────
document.addEventListener('click', async e => {
  const inline = e.target.closest('[data-cart-toggle-inline]');
  if (inline) { CartUI.open(); return; }
  const btn = e.target.closest('[data-quick-add]');
  if (!btn) return;
  e.preventDefault(); e.stopPropagation();
  const id = btn.dataset.quickAdd;
  btn.classList.add('is-loading');
  const products = await getCatalog();
  btn.classList.remove('is-loading');
  const p = products.find(x => x.id === id);
  const sd = document.getElementById('saved-drawer');
  if (sd && sd.contains(btn) && sd._close) sd._close();
  if (!p) { window.location.href = btn.closest('.product-card')?.querySelector('a')?.href || '/shop.html'; return; }
  window.cfTrack?.('select_item', { item_list_name: btn.closest('[data-list-name]')?.dataset.listName || 'Grid', items: [{ item_id: p.id, item_name: cleanTitle(p.title), item_category: p.category }] });
  if (p.variants.length === 1) addWithCelebration(p, p.variants[0], btn);
  else openVariantPicker(p, (prod, variant) => addWithCelebration(prod, variant, btn));
});

// ── Saved items (wishlist) ────────────────────────────────────────
function savedList() { return store.get(SAVED_KEY, []); }
function syncSaved() {
  const list = savedList();
  const ids = new Set(list.map(s => s.id));
  document.querySelectorAll('[data-save]').forEach(b => {
    const on = ids.has(b.dataset.save);
    b.classList.toggle('is-saved', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  document.querySelectorAll('[data-saved-count]').forEach(c => { c.textContent = list.length; c.hidden = list.length === 0; });
  renderSavedDrawer();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-save]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  let list = savedList();
  const id = b.dataset.save;
  if (list.some(s => s.id === id)) {
    list = list.filter(s => s.id !== id);
    toast('Removed from Saved.');
  } else {
    list.unshift({ id, title: b.dataset.saveTitle, url: b.dataset.saveUrl, img: b.dataset.saveImg, price: Number(b.dataset.savePrice || 0) });
    list = list.slice(0, 40);
    window.cfTrack?.('add_to_wishlist', { currency: 'USD', value: Number(b.dataset.savePrice || 0) / 100, items: [{ item_id: id, item_name: b.dataset.saveTitle }] });
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    try { navigator.vibrate?.(8); } catch { /* unsupported */ }
    toast(`<strong>Saved.</strong> Find it anytime under <button type="button" class="toast-link" data-saved-toggle>Saved ♥</button>`);
  }
  store.set(SAVED_KEY, list);
  syncSaved();
});

let savedDrawer = null;
function ensureSavedDrawer() {
  if (savedDrawer) return savedDrawer;
  document.body.insertAdjacentHTML('beforeend', `<div class="cart-overlay" id="saved-overlay" aria-hidden="true"></div>
    <aside class="cart-drawer saved-drawer" id="saved-drawer" role="dialog" aria-modal="true" aria-label="Saved items" tabindex="-1">
      <div class="cart-drawer-header"><h2 class="cart-drawer-title">Saved <span aria-hidden="true">♥</span></h2>
      <button class="cart-close" type="button" id="saved-close" aria-label="Close saved items"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div>
      <div class="cart-items" id="saved-items"></div>
    </aside>`);
  savedDrawer = document.getElementById('saved-drawer');
  const close = () => { savedDrawer.classList.remove('open'); document.getElementById('saved-overlay').classList.remove('open'); document.body.style.overflow = ''; };
  document.getElementById('saved-close').addEventListener('click', close);
  document.getElementById('saved-overlay').addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && savedDrawer.classList.contains('open')) close(); });
  savedDrawer._close = close;
  renderSavedDrawer();
  return savedDrawer;
}
function renderSavedDrawer() {
  const box = document.getElementById('saved-items');
  if (!box) return;
  const list = savedList();
  box.innerHTML = list.length ? list.map(s => `<div class="cart-item saved-item">
      <div class="cart-item-img">${s.img ? `<img src="${esc(cdn(s.img, 160))}" data-src="${esc(s.img)}" onerror="this.onerror=null;this.src=this.dataset.src" alt="" width="72" height="72" loading="lazy">` : ''}</div>
      <div class="cart-item-details"><a class="cart-item-name" href="${esc(s.url)}">${esc(s.title)}</a><p class="cart-item-variant">From ${fmt(s.price)}</p>
      <div class="cart-item-row"><button type="button" class="btn btn-sm btn-primary" data-quick-add="${esc(s.id)}">Add to bag</button></div></div>
      <button class="cart-remove-btn" type="button" data-save="${esc(s.id)}" aria-label="Remove ${esc(s.title)} from Saved"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
    </div>`).join('')
    : `<div class="cart-empty"><svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M20.8 5.6a5 5 0 00-7.1 0L12 7.3l-1.7-1.7a5 5 0 00-7.1 7.1L12 21.5l8.8-8.8a5 5 0 000-7.1z"/></svg>
      <p class="cart-empty-title">Nothing saved yet.</p><p class="cart-empty-sub">Tap the ♥ on any design to keep it here.</p><a class="btn btn-primary btn-sm" href="/shop.html">Browse designs</a></div>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-saved-toggle]');
  if (!t) return;
  e.preventDefault();
  const d = ensureSavedDrawer();
  renderSavedDrawer();
  CartUI.close();
  d.classList.add('open');
  document.getElementById('saved-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  setTimeout(() => d.focus({ preventScroll: true }), 50);
});
window.addEventListener('storage', e => { if (e.key === SAVED_KEY) syncSaved(); });

// ── Recently viewed ───────────────────────────────────────────────
export function recordView(p) {
  if (!p || !p.id) return;
  const lo = Math.min(...(p.variants || [{ price: 0 }]).map(v => v.price));
  const list = store.get(RECENT_KEY, []).filter(x => x.id !== p.id);
  list.unshift({ id: p.id, title: cleanTitle(p.cleanTitle || p.title), url: p.productUrl, img: p.image, price: lo });
  store.set(RECENT_KEY, list.slice(0, 8));
}
function renderRecent() {
  document.querySelectorAll('[data-recently-viewed]').forEach(box => {
    const exclude = box.dataset.exclude;
    const list = store.get(RECENT_KEY, []).filter(x => x.id !== exclude).slice(0, 6);
    const section = box.closest('[data-recent-section]') || box;
    if (!list.length) { section.hidden = true; return; }
    section.hidden = false;
    box.innerHTML = list.map(x => `<a class="recent-card" href="${esc(x.url)}">${x.img ? `<img src="${esc(cdn(x.img, 320))}" data-src="${esc(x.img)}" onerror="this.onerror=null;this.src=this.dataset.src" alt="" width="160" height="160" loading="lazy">` : ''}<span>${esc(x.title)}</span><strong>${fmt(x.price)}</strong></a>`).join('');
  });
}

// ── Daily verse reveal ────────────────────────────────────────────
// Public-domain translations only (KJV / WEB), so quoting is safe.
const VERSES = [
  ['For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind.', '2 Timothy 1:7 (KJV)', '/collections/faith-over-fear', 'Faith Over Fear'],
  ['Casting all your care upon him; for he careth for you.', '1 Peter 5:7 (KJV)', '/collections/therapy', 'The Therapy Collection'],
  ['Whatsoever ye do, do it heartily, as to the Lord, and not unto men.', 'Colossians 3:23 (KJV)', '/guides/pray-work-repeat-meaning.html', 'Pray. Work. Repeat.'],
  ['For whosoever shall call upon the name of the Lord shall be saved.', 'Romans 10:13 (KJV)', '/collections/jesus-saves', 'Jesus Saves'],
  ['Thy word is a lamp unto my feet, and a light unto my path.', 'Psalm 119:105 (KJV)', '/collections/therapy', 'Scripture Is My Therapy'],
  ['Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.', 'Philippians 4:6 (KJV)', '/collections/therapy', 'Prayer Is My Therapy'],
  ['What time I am afraid, I will trust in thee.', 'Psalm 56:3 (KJV)', '/collections/faith-over-fear', 'Faith Over Fear'],
  ['Let your light so shine before men, that they may see your good works, and glorify your Father which is in heaven.', 'Matthew 5:16 (KJV)', '/shop.html', 'the full collection'],
  ['And we know that all things work together for good to them that love God.', 'Romans 8:28 (KJV)', '/shop.html', 'I Thought It Was Over'],
  ['Now faith is the substance of things hoped for, the evidence of things not seen.', 'Hebrews 11:1 (KJV)', '/collections/christian-shirts', 'Built by Faith'],
  ['Come unto me, all ye that labour and are heavy laden, and I will give you rest.', 'Matthew 11:28 (KJV)', '/collections/therapy', 'The Therapy Collection'],
  ['I can do all things through Christ which strengtheneth me.', 'Philippians 4:13 (KJV)', '/collections/christian-shirts', 'Work Hard, God First'],
];
function dayIndex() { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000) % VERSES.length; }
function initVerseCard() {
  document.querySelectorAll('[data-verse-card]').forEach(card => {
    const [text, ref, href, label] = VERSES[dayIndex()];
    const q = card.querySelector('[data-verse-text]'), r = card.querySelector('[data-verse-ref]'), l = card.querySelector('[data-verse-link]');
    if (q) q.textContent = '“' + text + '”';
    if (r) r.textContent = ref;
    if (l) { l.href = href; l.textContent = 'Wear it: ' + label + ' →'; }
    const btn = card.querySelector('[data-verse-reveal]');
    const today = new Date().toISOString().slice(0, 10);
    const seen = store.get('cf_verse_seen', '') === today;
    if (seen) card.classList.add('is-revealed');
    btn?.addEventListener('click', () => {
      card.classList.add('is-revealed');
      store.set('cf_verse_seen', today);
      if (!seen) { const b = btn.getBoundingClientRect(); confetti(b.left + b.width / 2, b.top, 18); }
    });
    card.querySelector('[data-verse-share]')?.addEventListener('click', async () => {
      const shareText = `“${text}” — ${ref}`;
      try {
        window.cfTrack?.('share', { method: navigator.share ? 'native' : 'copy', content_type: 'verse', item_id: ref });
        if (navigator.share) await navigator.share({ text: shareText, url: 'https://christos.fashion/' });
        else { await navigator.clipboard.writeText(shareText + ' https://christos.fashion/'); toast('Verse copied — pass it on.'); }
      } catch { /* dismissed */ }
    });
  });
}

// ── "Find your message" quiz ──────────────────────────────────────
const QUIZ = {
  anxious: { title: 'Faith Over Fear', verse: '“What time I am afraid, I will trust in thee.” — Psalm 56:3', why: 'For the season when anxiety is loud. A daily reminder of who gets the final word.', href: '/collections/faith-over-fear', img: '/assets/designs/faith-over-fear-clean.webp' },
  heavy: { title: 'The Therapy Collection', verse: '“Casting all your care upon him; for he careth for you.” — 1 Peter 5:7', why: 'For the weight nobody else can see. Scripture and prayer, worn where you can see them.', href: '/collections/therapy', img: '/assets/designs/prayer-is-my-therapy.webp' },
  grind: { title: 'Pray. Work. Repeat.', verse: '“Whatsoever ye do, do it heartily, as to the Lord.” — Colossians 3:23', why: 'For builders, students and early risers who want faith and discipline in the same sentence.', href: '/collections/christian-shirts', img: '/assets/designs/pray-work-repeat-clean.webp' },
  comeback: { title: 'I Thought It Was Over', verse: '“All things work together for good to them that love God.” — Romans 8:28', why: 'For the chapter that looked finished — until God opened another door.', href: '/collections/christian-shirts', img: '/assets/designs/i-thought-it-was-over-clean.webp' },
  bold: { title: 'Jesus Saves', verse: '“Whosoever shall call upon the name of the Lord shall be saved.” — Romans 10:13', why: 'The Gospel in two words. For the believer ready to start the conversation.', href: '/collections/jesus-saves', img: '/assets/designs/jesus-saves-hat-clean.webp' },
};
function initQuiz() {
  document.querySelectorAll('[data-quiz]').forEach(q => {
    const out = q.querySelector('[data-quiz-result]');
    q.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => {
      const r = QUIZ[b.dataset.answer];
      if (!r || !out) return;
      q.querySelectorAll('[data-answer]').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      out.innerHTML = `<div class="quiz-result-card"><img src="${r.img}" alt="${esc(r.title)} design artwork" width="160" height="160" loading="lazy"><div><p class="eyebrow">Your message</p><h3>${esc(r.title)}</h3><p class="quiz-verse">${esc(r.verse)}</p><p>${esc(r.why)}</p><a class="btn btn-primary btn-sm" href="${r.href}">Shop ${esc(r.title)} →</a></div></div>`;
      out.hidden = false;
      out.classList.remove('in'); void out.offsetWidth; out.classList.add('in');
      // Do not transmit faith-related quiz answers to analytics or ad platforms.
    }));
  });
}

// ── Scroll progress + nav dropdown ────────────────────────────────
function initScrollProgress() {
  const bar = document.querySelector('.scroll-progress span');
  if (!bar) return;
  let ticking = false;
  const update = () => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, window.scrollY / h) : 0})`;
    ticking = false;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}
function initDropdown() {
  document.querySelectorAll('.nav-dd').forEach(dd => {
    const btn = dd.querySelector('.nav-dd-btn');
    const set = open => { dd.classList.toggle('open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    btn.addEventListener('click', e => { e.stopPropagation(); set(!dd.classList.contains('open')); });
    document.addEventListener('click', e => { if (!dd.contains(e.target)) set(false); });
    dd.addEventListener('keydown', e => { if (e.key === 'Escape') { set(false); btn.focus(); } });
  });
}

// ── Keyboard focus trap for open dialogs (bag, saved, options, menu) ──
// Keeps Tab / Shift+Tab inside whichever overlay is open so keyboard and
// screen-reader users can't wander into the page hidden behind it.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';
function openDialog() {
  const menu = document.getElementById('nav-drawer');
  if (menu && menu.classList.contains('open')) return { root: menu, extra: document.getElementById('hamburger') };
  const picker = document.querySelector('.variant-modal-overlay.open .variant-modal');
  if (picker) return { root: picker };
  const saved = document.getElementById('saved-drawer');
  if (saved && saved.classList.contains('open')) return { root: saved };
  const bag = document.getElementById('cart-drawer');
  if (bag && bag.classList.contains('open')) return { root: bag };
  return null;
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const d = openDialog();
  if (!d) return;
  const items = Array.from(d.root.querySelectorAll(FOCUSABLE)).filter(el => el.offsetParent !== null || el === document.activeElement);
  if (d.extra) items.unshift(d.extra);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  const inside = items.includes(document.activeElement) || d.root === document.activeElement;
  if (!inside) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && (document.activeElement === first || document.activeElement === d.root)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// ── Measurement hooks (GA4-only events; nothing fires without consent) ──
function cardItem(card) {
  return { item_id: card.dataset.productId, item_name: card.querySelector('.product-name')?.textContent.trim(), item_category: card.dataset.category, price: Number(card.dataset.price || 0) / 100 };
}
// view_item_list once per list, when a shopper actually scrolls to it.
function initListViews() {
  if (!('IntersectionObserver' in window)) return;
  const seen = new Set();
  const send = grid => {
    const cards = Array.from(grid.querySelectorAll('.product-card'));
    if (!cards.length || seen.has(grid)) return;
    seen.add(grid); io.unobserve(grid);
    window.cfTrack?.('view_item_list', { item_list_name: grid.dataset.listName || 'Grid', items: cards.map((c, index) => ({ ...cardItem(c), index })) });
  };
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    // Home grids start with fallback cards and are filled in later.
    if (e.isIntersecting && e.target.getAttribute('aria-busy') !== 'true') send(e.target);
  }), { threshold: 0.1 });
  document.querySelectorAll('.product-grid').forEach(grid => {
    io.observe(grid);
    new MutationObserver(() => { if (!seen.has(grid)) { io.unobserve(grid); io.observe(grid); } }).observe(grid, { attributes: true, attributeFilter: ['aria-busy'] });
  });
}
document.addEventListener('click', e => {
  const link = e.target.closest('.product-card-main-link');
  const card = link && link.closest('.product-card');
  if (card) window.cfTrack?.('select_item', { item_list_name: card.closest('[data-list-name]')?.dataset.listName || 'Grid', items: [cardItem(card)] });
});
document.addEventListener('click', e => {
  const cta = e.target.closest('[data-track]');
  if (cta) window.cfTrack?.('select_promotion', { promotion_name: cta.dataset.track, creative_slot: cta.dataset.trackSlot || location.pathname });
  const guideLink = e.target.closest('a[href^="/guides/"]');
  if (guideLink) window.cfTrack?.('select_content', { content_type: 'guide', item_id: guideLink.getAttribute('href') });
});

// ── Boot ──────────────────────────────────────────────────────────
function boot() {
  syncSaved();
  renderRecent();
  initVerseCard();
  initQuiz();
  initScrollProgress();
  initDropdown();
  initListViews();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

window.CFEngage = { toast, confetti, recordView, syncSaved, renderRecent, addWithCelebration };
