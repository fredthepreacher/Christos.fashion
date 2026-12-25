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

// Production checkout is fail-closed until retail tax registration and calculation
// have been reviewed. Explicitly enable only after the hold is approved for release.
function isCheckoutPaused(event) {
  return !isPreview(event) && process.env.CHRISTOS_CHECKOUT_ENABLED !== 'true';
}

module.exports = { hostOf, isPreviewHost, isPreview, isLiveStripeKey, isCheckoutPaused };
