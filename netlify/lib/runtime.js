// ============================================================
// Which deploy is this function running in?
//
// Preview and branch deploys inherit site-wide environment variables unless
// they are scoped, so a preview could otherwise hold LIVE Stripe and Printify
// credentials. These helpers let money- and order-moving code refuse to act
// anywhere except production, whatever the environment contains.
//
// deploy-context.json is committed as "production" and rewritten by
// tools/prepare-preview.cjs, which netlify.toml runs for deploy previews and
// branch deploys only. The hostname check is an independent second signal.
// ============================================================
const deployContext = require('./deploy-context.json');

function hostOf(event) {
  const h = (event && event.headers) || {};
  return String(h.host || h.Host || '').toLowerCase().split(':')[0];
}

// "<branch|deploy id|deploy-preview-N>--<site>.netlify.app", or a local dev server.
function isPreviewHost(host) {
  return /--[a-z0-9-]+\.netlify\.app$/.test(host) || host === 'localhost' || host === '127.0.0.1';
}

function isPreview(event) {
  return deployContext.context !== 'production' || isPreviewHost(hostOf(event));
}

function isLiveStripeKey(key) { return /^(sk|rk)_live_/.test(String(key || '')); }

// How sales tax is worked out at checkout. 'stripe' asks Stripe Tax for the
// amount (see lib/sales-tax.js). Anything else means no tax is collected.
function salesTaxMode() { return process.env.CHRISTOS_SALES_TAX === 'stripe' ? 'stripe' : ''; }

// Production checkout is fail-closed: it opens only when the owner has released
// the hold AND sales tax collection is configured. One without the other keeps
// it paused, so the store cannot start selling without collecting tax.
function isCheckoutPaused(event) {
  return !isPreview(event) && (process.env.CHRISTOS_CHECKOUT_ENABLED !== 'true' || !salesTaxMode());
}

// Can a shopper place an order on this deploy right now? Pages, structured data
// and the product feed use this so they never advertise what cannot be bought.
// A preview takes orders only with a Stripe test key.
function acceptsOrders(event) {
  const key = process.env.STRIPE_SECRET_KEY;
  return isPreview(event) ? !!key && !isLiveStripeKey(key) : !isCheckoutPaused(event);
}

module.exports = { hostOf, isPreviewHost, isPreview, isLiveStripeKey, salesTaxMode, isCheckoutPaused, acceptsOrders };
