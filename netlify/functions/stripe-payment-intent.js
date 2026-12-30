// ============================================================
// Netlify Function: stripe-payment-intent
// POST /api/stripe-payment-intent
//
// Receives the cart (items + quantities + variant prices) and
// a shipping address, calculates the total server-side (so the
// client can't manipulate prices), then creates a Stripe
// PaymentIntent and returns the client_secret.
//
// Env vars required:
//   STRIPE_SECRET_KEY        — your Stripe secret key (sk_live_... or sk_test_...)
//   PRINTIFY_API_KEY         — used to verify variant prices from Printify
//   PRINTIFY_SHOP_ID
//
// Body JSON shape:
// {
//   items: [{ productId, variantId, quantity }],
//   shipping: { name, address1, city, state, zip, country }
// }
// ============================================================

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { createHash } = require('node:crypto');
const { encodeLineItems, LINE_ITEMS_KEY } = require('../lib/order-metadata');
const { isPreview, isLiveStripeKey, isCheckoutPaused, salesTaxMode } = require('../lib/runtime');
const { calculateSalesTax } = require('../lib/sales-tax');
const PRINTIFY_BASE = 'https://api.printify.com/v1';

// Flat shipping cost in cents. Adjust or add logic for free-shipping threshold.
const SHIPPING_COST_CENTS = 599; // $5.99
const FREE_SHIPPING_THRESHOLD_CENTS = 5000; // $50.00
const MAX_QUANTITY = 10; // per variant; mirrored by MAX_QTY in js/cart.js
const MAX_LINES = 10;    // distinct variants per order (Stripe metadata must fit them)
const MAX_UNITS = 50;    // pieces per order; bigger orders go through a group quote
const MAX_BODY_BYTES = 20000;

// Checkout ships to the 50 states and DC. Anything else would be accepted by
// Stripe and only fail, or cost more, after the shopper has paid.
const US_STATES = new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ ' +
  'NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY').split(' '));
const FIELD_LIMITS = { name: 100, email: 254, phone: 30, address1: 120, address2: 120, city: 80, state: 2, zip: 10 };

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return cors(204, '');
  if (event.httpMethod !== 'POST') return cors(405, JSON.stringify({ error: 'Method not allowed' }));
  if (isCheckoutPaused(event)) {
    return cors(503, JSON.stringify({ error: 'Checkout is temporarily paused. Please check back soon.', code: 'checkout_paused' }));
  }

  if (Buffer.byteLength(event.body || '') > MAX_BODY_BYTES) return cors(413, JSON.stringify({ error: 'That order is too large to process.' }));

  let body;
  try {
    body = JSON.parse(event.body ?? '{}');
  } catch {
    return cors(400, JSON.stringify({ error: 'Invalid JSON body' }));
  }

  // quoteOnly returns the full total, tax included, without creating a payment.
  const { items: rawItems, shipping, meta, attemptId, quoteOnly } = body || {};

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return cors(400, JSON.stringify({ error: 'Cart is empty' }));
  }

  // Refuse an oversized cart outright. Dropping the extra lines would charge
  // for a different order than the one on screen.
  if (rawItems.length > MAX_LINES) {
    return cors(400, JSON.stringify({ error: `Please keep to ${MAX_LINES} different items per order, or request a group quote.`, code: 'too_many_lines' }));
  }

  // Only identifiers and a quantity are read from the browser. Any price,
  // currency or shipping amount it sends is ignored.
  const merged = new Map();
  let units = 0;
  for (const raw of rawItems) {
    const productId = String((raw && raw.productId) || '');
    const variantId = Number(raw && raw.variantId);
    const quantity = Number(raw && raw.quantity);
    // productId goes into a Printify API path, so its shape is enforced.
    if (!/^[a-f0-9]{24}$/i.test(productId) || !Number.isInteger(variantId) || variantId <= 0) {
      return cors(400, JSON.stringify({ error: 'An item in your bag is not valid. Please remove it and add it again.' }));
    }
    const key = `${productId}:${variantId}`;
    const total = (merged.has(key) ? merged.get(key).quantity : 0) + quantity;
    // Reject rather than clamp: charging for a different quantity than the
    // shopper was shown is never acceptable.
    if (!Number.isInteger(quantity) || quantity < 1 || total > MAX_QUANTITY) {
      return cors(400, JSON.stringify({ error: `Please choose between 1 and ${MAX_QUANTITY} of each item. For larger orders, request a group quote.`, code: 'quantity_limit' }));
    }
    merged.set(key, { productId, variantId, quantity: total });
    units += quantity;
  }
  if (units > MAX_UNITS) {
    return cors(400, JSON.stringify({ error: `Orders of more than ${MAX_UNITS} pieces need a group quote. Please contact us.`, code: 'too_many_units' }));
  }
  const items = [...merged.values()];

  // Validate shipping server-side before accepting payment. Client-side validation
  // improves UX, but it cannot be trusted for fulfillment-critical data.
  const shippingError = validateUSShipping(shipping);
  if (shippingError) {
    return cors(400, JSON.stringify({ error: shippingError }));
  }

  const { PRINTIFY_API_KEY, PRINTIFY_SHOP_ID, STRIPE_SECRET_KEY } = process.env;
  if (!PRINTIFY_API_KEY || !PRINTIFY_SHOP_ID || !STRIPE_SECRET_KEY) {
    return cors(500, JSON.stringify({ error: 'Server misconfiguration' }));
  }
  if (isPreview(event) && isLiveStripeKey(STRIPE_SECRET_KEY)) {
    return cors(403, JSON.stringify({ error: 'Checkout is turned off on this preview.', code: 'preview_live_blocked' }));
  }

  try {
    // Verify prices server-side by fetching each product from Printify
    let subtotalCents = 0;
    const lineItems = [];
    const pricedLines = [];

    for (const item of items) {
      const res = await fetch(
        `${PRINTIFY_BASE}/shops/${PRINTIFY_SHOP_ID}/products/${item.productId}.json`,
        { headers: { Authorization: `Bearer ${PRINTIFY_API_KEY}` } }
      );

      // A Printify outage is our problem, not a missing product: let it reach
      // the generic 500 so the shopper is asked to retry, not to empty the bag.
      if (!res.ok && res.status !== 404) throw new Error(`Printify product lookup failed: ${res.status}`);

      const product = res.ok ? await res.json() : null;
      const variant = product && product.visible !== false &&
        (product.variants || []).find(v => v.id === item.variantId && v.is_enabled && v.is_available !== false);

      if (!variant || !Number.isInteger(variant.price) || variant.price <= 0) {
        return cors(409, JSON.stringify({
          error: 'An item in your bag is no longer available. Please remove it to continue.',
          code: 'item_unavailable',
          productId: item.productId,
          variantId: item.variantId,
        }));
      }

      const qty = item.quantity;
      subtotalCents += variant.price * qty;

      // Keep metadata intentionally compact; the webhook only needs these
      // fulfillment identifiers. Pricing is already locked into the PI amount.
      lineItems.push({
        product_id: product.id,
        variant_id: variant.id,
        quantity: qty,
      });
      pricedLines.push({ reference: `${product.id}:${variant.id}`, amountCents: variant.price * qty, quantity: qty });
    }

    const shippingCents =
      subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : SHIPPING_COST_CENTS;

    // If tax cannot be worked out, nothing is charged: guessing would leave the
    // store owing the difference.
    let tax = { taxCents: 0, calculationId: '' };
    if (salesTaxMode()) {
      try {
        tax = await calculateSalesTax(stripe, { lines: pricedLines, shippingCents, shipping });
      } catch (err) {
        console.error('sales tax calculation failed:', err.message);
        return cors(503, JSON.stringify({ error: 'We could not work out sales tax for that address. You have not been charged. Please check the address and try again.', code: 'tax_unavailable' }));
      }
    }
    const taxCents = tax.taxCents;
    const totalCents = subtotalCents + shippingCents + taxCents;
    const totals = { subtotalCents, shippingCents, taxCents, totalCents };
    if (quoteOnly === true) return cors(200, JSON.stringify(totals));

    // Create Stripe PaymentIntent
    const params = {
      amount:   totalCents,
      currency: 'usd',
      // Store everything we need to create the Printify order in the webhook
      metadata: {
        // Compact encoding: Stripe caps metadata values at 500 characters and
        // the old JSON form blew past that at 7+ distinct items, failing
        // checkout outright. The shipping address is NOT duplicated here —
        // Stripe stores it natively below, and the webhook reads it back from
        // there via shippingFromIntent().
        [LINE_ITEMS_KEY]: encodeLineItems(lineItems),
        subtotal:   subtotalCents,
        shipping_cost: shippingCents,
        // Sales tax held for the state, kept apart so it can be reported and is
        // never counted as revenue.
        ...(salesTaxMode() ? { sales_tax: taxCents, tax_calculation: tax.calculationId } : {}),
        // Meta Conversions API attribution signals, captured here because the
        // webhook that reports the Purchase has no browser context of its own.
        // These are opaque ad-click/browser identifiers, not personal data.
        ...metaAttribution(meta, event),
      },
      receipt_email: shipping.email,
      shipping: {
        name: shipping.name,
        phone: shipping.phone || undefined,
        address: {
          line1: shipping.address1,
          line2: shipping.address2 || undefined,
          city: shipping.city,
          state: shipping.state.trim().toUpperCase(),
          postal_code: shipping.zip,
          country: 'US',
        },
      },
      automatic_payment_methods: { enabled: true },
    };

    // Same checkout attempt + same order = same PaymentIntent. A double click,
    // a retry after a declined card or a retry after a dropped connection can
    // therefore never produce a second charge.
    // The tax calculation id is new on every request, so it stays out of the key.
    const fingerprint = JSON.stringify(params, (k, v) => (k === 'tax_calculation' ? undefined : v));
    const options = /^[A-Za-z0-9-]{16,64}$/.test(String(attemptId || ''))
      ? { idempotencyKey: 'cf_' + createHash('sha256').update(attemptId + fingerprint).digest('hex') }
      : undefined;
    const paymentIntent = await stripe.paymentIntents.create(params, options);

    return cors(200, JSON.stringify({
      clientSecret:   paymentIntent.client_secret,
      ...totals,
    }));
  } catch (err) {
    // Every message the shopper can act on is returned as an explicit 4xx
    // above. Anything reaching here is an unexpected upstream failure whose
    // text can quote Stripe or Printify internals, so it stays in the logs.
    console.error('stripe-payment-intent error:', err);
    return cors(500, JSON.stringify({ error: 'Unable to start checkout right now. Please try again.' }));
  }
};

// Stripe metadata values are capped at 500 characters and 50 keys, so every
// field here is trimmed hard. Omit anything empty rather than storing "".
function metaAttribution(meta, event) {
  // Nothing about the browser is stored unless the visitor accepted tracking.
  if (!meta || meta.consent !== true) return {};
  const headers = event.headers || {};
  const out = {
    fbp: String((meta && meta.fbp) || '').slice(0, 128),
    fbc: String((meta && meta.fbc) || '').slice(0, 255),
    client_ip: String(headers['x-nf-client-connection-ip'] || headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64),
    // '1' only when the visitor accepted the consent bar. The webhook refuses
    // to send a Conversions API event without it.
    mkt_consent: '1',
    client_ua: String(headers['user-agent'] || '').slice(0, 480),
    src_url: String((meta && meta.sourceUrl) || '').slice(0, 480),
  };
  Object.keys(out).forEach(k => { if (!out[k]) delete out[k]; });
  return out;
}

function validateUSShipping(shipping) {
  if (!shipping || typeof shipping !== 'object') return 'Shipping address is required';
  const required = ['name', 'email', 'address1', 'city', 'state', 'zip'];
  for (const key of required) {
    if (!String(shipping[key] || '').trim()) return `Missing shipping field: ${key}`;
  }
  if (String(shipping.country || 'US').toUpperCase() !== 'US') return 'Checkout is currently available for U.S. delivery only';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(shipping.email).trim())) return 'Enter a valid email address';
  for (const [key, max] of Object.entries(FIELD_LIMITS)) {
    const value = shipping[key];
    if (value == null) continue;
    if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f]/.test(value)) return `Please check this shipping field: ${key}`;
  }
  if (!US_STATES.has(shipping.state.trim().toUpperCase())) return 'Enter a two-letter code for a U.S. state or DC. For military addresses or U.S. territories, contact us first.';
  if (!/^\d{5}(-\d{4})?$/.test(String(shipping.zip).trim())) return 'Enter a valid U.S. ZIP code';
  return '';
}

function cors(status, body) {
  return {
    statusCode: status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
    body,
  };
}
