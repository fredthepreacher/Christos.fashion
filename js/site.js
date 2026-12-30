// ============================================================
// CHRISTOS.FASHION — Site entry module (loaded on every page)
// Wires the cart drawer + engagement layer everywhere, so the bag,
// saved items and toasts behave the same on policy pages, guides,
// products and collections. Page-specific modules (home-loader,
// pdp) import the same singletons, so nothing initialises twice.
// ============================================================
import { CartUI } from './cart.js';
import './engage.js';

CartUI.init();

// While checkout is closed, say so everywhere instead of letting a shopper find
// out after filling a bag. Browsing and saving a bag keep working.
(window.cfConfig || fetch('/api/public-config').then(r => (r.ok ? r.json() : {})))
  .then(cfg => {
    if (!cfg || cfg.checkoutPaused !== true) return;
    document.documentElement.classList.add('orders-closed');
    const bar = document.querySelector('.announce-rotator');
    if (bar) bar.innerHTML = '<p><strong>Orders open soon.</strong> Browse now and save your bag.</p>';
    const go = document.querySelector('.cart-checkout-btn');
    if (go) {
      go.removeAttribute('href');
      go.setAttribute('role', 'link');
      go.setAttribute('aria-disabled', 'true');
      go.textContent = 'Checkout opens soon';
      const note = document.querySelector('.cart-assure');
      if (note) note.textContent = 'Your bag is saved on this device until orders open.';
    }
  })
  .catch(() => { /* the payment endpoint still enforces the hold */ });
