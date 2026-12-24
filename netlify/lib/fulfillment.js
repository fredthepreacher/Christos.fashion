// ============================================================
// One payment, one Printify order.
//
// Stripe can deliver an event twice, even at the same moment, and a request to
// Printify can fail after the order was created. Printify documents neither an
// idempotency key nor any promise to reject a repeated external_id, so the
// guarantee has to be made here.
//
// The lock is a Stripe idempotency key. Two deliveries that try to claim
// attempt N send the same key with different tokens; Stripe accepts the first
// and rejects the second. The state lives in the PaymentIntent's metadata, so
// it survives redeploys and can be read in the Stripe dashboard:
//
//   fulfillment_state  submitting    a delivery is talking to Printify, or
//                                    stopped before it learned the outcome
//                      released      Printify refused it; safe to try again
//                      submitted     done (printify_order_id is set)
//                      needs_review  unknown outcome too often; a person decides
//
// Limits: this narrows duplicates to one case. If Printify created an order,
// the reply was lost AND the order is still missing from Printify's list two
// minutes later, a second order is possible.
// ============================================================
const { randomUUID } = require('node:crypto');
const PRINTIFY_BASE = 'https://api.printify.com/v1';
const SETTLE_MS = 2 * 60 * 1000; // longer than any function can run
const MAX_UNKNOWN = 2;           // unknown outcomes before a person must look
const LOOKUP_PAGES = 5;          // Printify returns at most 10 orders a page

const wait = reason => ({ action: 'wait', reason });
const done = reason => ({ action: 'done', reason });

async function claimFulfillment(stripe, printify, intentId, now = Date.now()) {
  const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
  const m = intent.metadata || {};
  if (m.printify_order_id) return done('Order already exists in Printify');

  const charge = intent.latest_charge;
  if (charge && typeof charge === 'object' && (charge.refunded || charge.amount_refunded > 0 || charge.disputed)) {
    return done('Payment was refunded or disputed; not fulfilled');
  }

  let unknown = Number(m.fulfillment_unknown) || 0;
  if (m.fulfillment_state === 'needs_review') return wait('Needs manual review; not fulfilled automatically');
  if (m.fulfillment_state === 'submitting') {
    if (now - Number(m.fulfillment_at) < SETTLE_MS) return wait('Another delivery is working on this order');
    // The earlier attempt never reported back. Look before trying again.
    const order = await findPrintifyOrder(printify, intentId);
    if (order) {
      await recordOrder(stripe, intentId, order.id);
      return done('Order already exists in Printify');
    }
    unknown += 1;
    if (unknown > MAX_UNKNOWN) {
      console.error('NEEDS REVIEW: repeated unknown Printify outcome for', intentId);
      await stripe.paymentIntents.update(intentId, { metadata: { fulfillment_state: 'needs_review' } });
      return wait('Needs manual review; not fulfilled automatically');
    }
  }

  const attempt = (Number(m.fulfillment_attempt) || 0) + 1;
  try {
    await stripe.paymentIntents.update(intentId, { metadata: {
      fulfillment_state: 'submitting',
      fulfillment_attempt: String(attempt),
      fulfillment_at: String(now),
      fulfillment_unknown: String(unknown),
      fulfillment_claim: randomUUID(),
    } }, { idempotencyKey: `cf_fulfill_${intentId}_${attempt}` });
  } catch (err) {
    // Lost the race, or Stripe is unavailable. Either way, do not submit.
    return wait('Could not claim this order: ' + (err.code || err.type || 'error'));
  }
  return { action: 'submit' };
}

async function findPrintifyOrder({ apiKey, shopId }, intentId) {
  for (let page = 1; page <= LOOKUP_PAGES; page++) {
    const res = await fetch(`${PRINTIFY_BASE}/shops/${shopId}/orders.json?limit=10&page=${page}`, { headers: { Authorization: `Bearer ${apiKey}` } });
    // Without an answer it is safer to wait than to risk a second order.
    if (!res.ok) throw new Error(`Printify order lookup failed: ${res.status}`);
    const orders = (await res.json()).data || [];
    // Line items carry "<intent id>-1", so the id is found wherever it is kept.
    const hit = orders.find(o => JSON.stringify(o).includes(intentId));
    if (hit) return hit;
    if (orders.length < 10) break;
  }
  return null;
}

// The order exists from here on, so a failed write is logged and never
// retried by submitting again: the claim stays open and is reconciled.
async function recordOrder(stripe, intentId, orderId) {
  try {
    await stripe.paymentIntents.update(intentId, { metadata: { fulfillment_state: 'submitted', printify_order_id: String(orderId) } });
  } catch (err) {
    console.error('Could not record Printify order on', intentId, err.message);
  }
}

async function releaseClaim(stripe, intentId, reason) {
  await stripe.paymentIntents.update(intentId, { metadata: { fulfillment_state: 'released', fulfillment_error: reason } });
}

module.exports = { claimFulfillment, findPrintifyOrder, recordOrder, releaseClaim, SETTLE_MS };
