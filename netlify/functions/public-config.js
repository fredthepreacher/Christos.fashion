// Public, non-secret measurement IDs for the browser.
// Anything returned here is visible to every visitor — only public IDs belong
// in this response. The Meta Conversions API token (META_CAPI_TOKEN) is
// deliberately NOT included; it is used server-side in stripe-webhook.js only.
const { hostOf, isPreview, acceptsOrders, salesTaxMode } = require('../lib/runtime');
exports.handler = async event => {
  // Test visits on a preview must not reach the real ad and analytics accounts.
  const live = !isPreview(event) || ['localhost', '127.0.0.1'].includes(hostOf(event));
  const body = {
    checkoutPaused: !acceptsOrders(event),
    salesTax: !!salesTaxMode(),
    ga4MeasurementId: (live && process.env.GA4_MEASUREMENT_ID) || '',
    googleAdsId: (live && process.env.GOOGLE_ADS_ID) || '',
    googleAdsPurchaseLabel: (live && process.env.GOOGLE_ADS_PURCHASE_LABEL) || '',
    // Lets a preview use Stripe test mode. Blank means the live key in checkout.html.
    stripePublishableKey: /^pk_/.test(process.env.STRIPE_PUBLISHABLE_KEY || '') ? process.env.STRIPE_PUBLISHABLE_KEY : '',
    metaPixelId: (live && process.env.META_PIXEL_ID) || '',
  };
  return { statusCode:200, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=300, s-maxage=900'}, body:JSON.stringify(body) };
};
