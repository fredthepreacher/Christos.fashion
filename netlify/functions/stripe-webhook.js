// ============================================================
// Netlify Function: stripe-webhook
// POST /api/stripe-webhook  (registered in your Stripe dashboard)
//
// Stripe calls this after a payment succeeds. We verify the
// webhook signature, then create a Printify order with the
// line items and shipping address we stored in PaymentIntent metadata.
//
// Env vars required:
//   STRIPE_SECRET_KEY
//   STRIPE_WEBHOOK_SECRET   — from Stripe dashboard → Webhooks → signing secret
//   PRINTIFY_API_KEY
//   PRINTIFY_SHOP_ID
// ============================================================

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { isConfigured, buildUserData, sendServerEvent } = require('../lib/meta-capi');
const { parseLineItems, shippingFromIntent, LINE_ITEMS_KEY, LEGACY_LINE_ITEMS_KEY } = require('../lib/order-metadata');
const { isPreview, isLiveStripeKey } = require('../lib/runtime');
const { claimFulfillment, findPrintifyOrder, recordOrder, releaseClaim } = require('../lib/fulfillment');
const PRINTIFY_BASE = 'https://api.printify.com/v1';

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  const sig = event.headers['stripe-signature'];
  const { STRIPE_WEBHOOK_SECRET, PRINTIFY_API_KEY, PRINTIFY_SHOP_ID } = process.env;
  if (!STRIPE_WEBHOOK_SECRET || !PRINTIFY_API_KEY || !PRINTIFY_SHOP_ID || !process.env.STRIPE_SECRET_KEY) {
    console.error('stripe-webhook missing required environment variables');
    return { statusCode: 500, body: 'Server misconfiguration' };
  }

  let stripeEvent;
  try {
    // Verify the event came from Stripe (prevents spoofed webhooks)
    stripeEvent = stripe.webhooks.constructEvent(
      event.body,           // raw body — must be the raw string, not parsed JSON
      sig,
      STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return { statusCode: 400, body: `Webhook Error: ${err.message}` };
  }

  // Only act on successful payments
  if (stripeEvent.type !== 'payment_intent.succeeded') {
    return { statusCode: 200, body: 'Event ignored' };
  }

  const intent = stripeEvent.data.object;

  // Real garments are printed and posted from here on. Only a live payment
  // arriving at the production deploy may do that. A Stripe test-mode payment
  // runs the same checks and the same lock, then stops where Printify would be
  // called. A live payment reaching a preview is acknowledged and left alone.
  const simulated = stripeEvent.livemode !== true;
  if (simulated ? isLiveStripeKey(process.env.STRIPE_SECRET_KEY) : isPreview(event)) {
    console.log('Fulfillment skipped (test event on a live key, or preview) for', intent.id);
    return { statusCode: 200, body: 'Verified; fulfillment skipped outside live production' };
  }

  // Payments made elsewhere in the same Stripe account (invoices, payment
  // links) also reach this endpoint. They carry none of the store's metadata.
  const metadata = intent.metadata || {};
  if (!metadata[LINE_ITEMS_KEY] && !metadata[LEGACY_LINE_ITEMS_KEY] && !metadata.shipping_cost) {
    return { statusCode: 200, body: 'Not a storefront order' };
  }

  // The cart comes from compact metadata (with a legacy JSON fallback for
  // PaymentIntents created before that encoding shipped). The address comes
  // from what Stripe itself recorded on the intent, so fulfillment no longer
  // depends on a metadata blob that could be truncated or missing.
  const lineItems = parseLineItems(intent.metadata);
  const shipping = shippingFromIntent(intent);

  if (!lineItems.length || !shipping.email || !shipping.address1) {
    console.error(
      'Missing fulfillment details on PaymentIntent', intent.id,
      '| items:', lineItems.length,
      '| email:', shipping.email ? 'yes' : 'no',
      '| address1:', shipping.address1 ? 'yes' : 'no'
    );
    return { statusCode: 500, body: 'Missing fulfillment metadata; retry requested' };
  }

  // The amount Stripe collected must cover what this order was priced at.
  const expected = Number(metadata.subtotal) + Number(metadata.shipping_cost) + (Number(metadata.sales_tax) || 0);
  if (intent.currency !== 'usd' || (Number.isFinite(expected) && Number(intent.amount_received) < expected)) {
    console.error('NEEDS REVIEW: amount or currency mismatch on', intent.id);
    return { statusCode: 500, body: 'Payment does not match the order; not fulfilled' };
  }

  // `claimed` turns true once this delivery owns the job; see fulfillment.js.
  let claimed = false;
  try {
    const printify = { apiKey: PRINTIFY_API_KEY, shopId: PRINTIFY_SHOP_ID, simulated };
    const claim = await claimFulfillment(stripe, printify, intent.id);
    if (claim.action !== 'submit') {
      console.log('Fulfillment', claim.action, 'for', intent.id, '-', claim.reason);
      return { statusCode: claim.action === 'done' ? 200 : 500, body: claim.reason };
    }
    claimed = true;

    // Build the Printify order payload
    // Docs: https://developers.printify.com/#create-a-new-order
    const printifyOrder = {
      external_id: intent.id,          // links Stripe payment to Printify order
      label:       `CF-${intent.id.slice(-8).toUpperCase()}`,
      line_items:  lineItems.map((item, index) => ({
        product_id: item.product_id,
        variant_id: item.variant_id,
        quantity:   item.quantity,
        external_id: `${intent.id}-${index + 1}`,
      })),
      shipping_method: 1,              // standard shipping; see Printify docs for options
      send_shipping_notification: true,
      address_to: {
        first_name: (shipping.name ?? '').split(' ')[0] ?? '',
        last_name:  (shipping.name ?? '').split(' ').slice(1).join(' ') ?? '',
        email:      shipping.email ?? '',
        phone:      shipping.phone ?? '',
        country:    shipping.country ?? 'US',
        region:     shipping.state ?? '',
        address1:   shipping.address1 ?? '',
        address2:   shipping.address2 ?? '',
        city:       shipping.city ?? '',
        zip:        shipping.zip ?? '',
      },
    };

    if (simulated) {
      await recordOrder(stripe, intent.id, `simulated_${intent.id}`, 'simulated');
      console.log('SIMULATED order for', intent.id, '-', printifyOrder.line_items.length, 'line items; Printify was not contacted');
      return { statusCode: 200, body: JSON.stringify({ simulated: true, line_items: printifyOrder.line_items }) };
    }

    const res = await fetch(
      `${PRINTIFY_BASE}/shops/${PRINTIFY_SHOP_ID}/orders.json`,
      {
        method:  'POST',
        headers: {
          Authorization: `Bearer ${PRINTIFY_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(printifyOrder),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      console.error('Printify order creation failed:', res.status, text.slice(0, 500));
      // A clear 4xx means no order exists, so the next delivery may submit
      // again. Anything else is ambiguous: the claim stays open and the next
      // delivery looks for the order in Printify before doing anything.
      const refused = res.status >= 400 && res.status < 500 && ![408, 409, 422].includes(res.status);
      const exists = !refused && await findPrintifyOrder(printify, intent.id);
      if (exists) {
        await recordOrder(stripe, intent.id, exists.id);
        return { statusCode: 200, body: 'Order already exists in Printify' };
      }
      if (refused || res.status === 422) await releaseClaim(stripe, intent.id, `printify_${res.status}`);
      return { statusCode: 500, body: 'Printify order creation failed; retry requested' };
    }

    const order = await res.json();
    console.log('Printify order created:', order.id, '| Stripe:', intent.id);
    await recordOrder(stripe, intent.id, order.id);

    // Report the Purchase to Meta only now — after Stripe confirmed the payment
    // AND Printify accepted the order. Deliberately awaited (the function dies
    // once we return) but wrapped so a Meta outage can never fail fulfillment.
    await reportPurchaseToMeta(intent, lineItems);

    return { statusCode: 200, body: JSON.stringify({ printifyOrderId: order.id }) };
  } catch (err) {
    console.error('stripe-webhook order creation error:', claimed ? '(outcome unknown, will reconcile)' : '(before submission)', err.message);
    return { statusCode: 500, body: 'Temporary order creation error; retry requested' };
  }
};

// ============================================================
// Meta Conversions API — server-side Purchase
//
// This is the authoritative Purchase signal. It is fired from the Stripe
// webhook rather than an open HTTP endpoint precisely because the webhook is
// signature-verified: nobody can forge a conversion by POSTing to the site.
//
// event_id is derived from the PaymentIntent id, which the browser Pixel also
// uses on order-success.html. Meta therefore deduplicates the pair, and a
// Stripe webhook retry re-sends the same id rather than double-counting.
// ============================================================
async function reportPurchaseToMeta(intent, lineItems) {
  try {
    if (!isConfigured()) return;
    // Respect the visitor's choice on the consent bar. No consent, no server event.
    if (intent.metadata.mkt_consent !== '1') {
      console.log('Meta Purchase skipped for', intent.id, '- no marketing consent');
      return;
    }

    const contents = (lineItems || []).map(li => ({
      id: String(li.product_id),
      quantity: Number(li.quantity) || 1,
    }));

    const result = await sendServerEvent({
      eventName: 'Purchase',
      eventId: 'purchase_' + intent.id,
      eventTime: intent.created,
      eventSourceUrl: intent.metadata.src_url || 'https://christos.fashion/checkout.html',
      actionSource: 'website',
      // Hashed contact details are customer matching, which this store does
      // not do. Only the ad-click and browser identifiers the visitor
      // consented to are sent.
      userData: buildUserData({
        fbp: intent.metadata.fbp,
        fbc: intent.metadata.fbc,
        clientIp: intent.metadata.client_ip,
        clientUserAgent: intent.metadata.client_ua,
      }),
      customData: {
        currency: String(intent.currency || 'usd').toUpperCase(),
        // Sales tax belongs to the state, so it is not part of the sale's value.
        value: (Number(intent.amount || 0) - (Number(intent.metadata.sales_tax) || 0)) / 100,
        content_type: 'product',
        content_ids: contents.map(c => c.id),
        contents,
        num_items: contents.reduce((n, c) => n + c.quantity, 0),
        order_id: intent.id,
      },
    });
    if (!result.sent && result.reason !== 'not_configured') {
      console.warn('Meta Purchase not recorded for', intent.id, '-', result.reason);
    }
  } catch (err) {
    console.error('reportPurchaseToMeta failed (order is unaffected):', err.message);
  }
}
