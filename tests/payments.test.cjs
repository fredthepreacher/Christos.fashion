// Checkout and webhook behaviour. No network: Stripe API calls and Printify
// are in-memory fakes. Webhook signatures use the real Stripe library.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { catalog } = require('./fixtures.cjs');

const RealStripe = require('stripe');
const real = new RealStripe('sk_test_offline');
let intents, creates, printifyOrders, printify, keys, stripeDown, tax;
const tick = () => new Promise(r => setTimeout(r, Math.random() * 4));
const HOUR = 3600e3;
// Pretends the earlier attempt started an hour ago, so it counts as settled.
const age = i => { intents.get(i.id).metadata.fulfillment_at = String(Date.now() - HOUR); };
const fakeStripe = () => ({
  // Florida-style answer: a rate on goods and shipping, only for Florida.
  tax: { calculations: { async create(params) {
    tax.calls.push(params);
    if (tax.down) throw new Error('tax down');
    const goods = params.line_items.reduce((n, l) => n + l.amount, 0) + (params.shipping_cost ? params.shipping_cost.amount : 0);
    const due = params.customer_details.address.state === 'FL' ? Math.round(goods * tax.rate) : 0;
    return { id: 'taxcalc_' + tax.calls.length, tax_amount_exclusive: due, amount_total: goods + due + (tax.wrongTotal ? 1 : 0) };
  } } },
  webhooks: real.webhooks,
  paymentIntents: {
    async create(params, options) {
      const key = options && options.idempotencyKey;
      creates.push({ params, key });
      const old = key && [...intents.values()].find(i => i._key === key);
      if (old) return old;
      const id = 'pi_test' + String(intents.size + 1).padStart(6, '0');
      const intent = { id, client_secret: id + '_secret', status: 'requires_payment_method', ...params, _key: key };
      intents.set(id, intent);
      return intent;
    },
    // Copies, like the real API: a caller never sees later changes.
    async retrieve(id) { await tick(); const i = intents.get(id); if (!i) throw new Error('No such payment_intent'); return structuredClone(i); },
    async update(id, params, options) {
      await tick();
      // Stripe's documented rule: same key + same parameters replays the first
      // result; same key + different parameters is an error.
      const key = options && options.idempotencyKey, sent = JSON.stringify(params);
      if (key && keys.has(key)) { if (keys.get(key) !== sent) throw Object.assign(new Error('Keys for idempotent requests can only be used with the same parameters'), { type: 'StripeIdempotencyError' }); return structuredClone(intents.get(id)); }
      if (key) keys.set(key, sent);
      if (stripeDown) throw new Error('stripe down');
      Object.assign(intents.get(id).metadata, params.metadata); return structuredClone(intents.get(id));
    },
  },
});
require.cache[require.resolve('stripe')].exports = fakeStripe;

const SECRET = 'whsec_offline_test';
Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_offline', STRIPE_WEBHOOK_SECRET: SECRET, PRINTIFY_API_KEY: 'fake', PRINTIFY_SHOP_ID: '1' });
for (const k of ['META_PIXEL_ID', 'META_CAPI_TOKEN']) delete process.env[k];
const pay = require('../netlify/functions/stripe-payment-intent');
const hook = require('../netlify/functions/stripe-webhook');
const status = require('../netlify/functions/payment-status');

beforeEach(() => {
  tax = { calls: [], rate: 0, down: false, wrongTotal: false };
  process.env.CHRISTOS_SALES_TAX = 'stripe';
  intents = new Map(); keys = new Map(); stripeDown = false; creates = []; printifyOrders = []; printify = { create: 200, list: 200, product: 200 };
  process.env.STRIPE_SECRET_KEY = 'sk_test_offline';
  process.env.CHRISTOS_CHECKOUT_ENABLED = 'true';
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    assert.ok(u.startsWith('https://api.printify.com/'), 'unexpected network call: ' + u);
    const reply = (code, body) => ({ ok: code < 300, status: code, json: async () => body, text: async () => JSON.stringify(body) });
    await tick();
    if (u.includes('/orders.json') && opts.method === 'POST') {
      const order = { id: 'ord_' + (printifyOrders.length + 1), ...JSON.parse(opts.body) };
      if (printify.create === 200 || printify.create === 'lost') printifyOrders.unshift(order);
      if (printify.create === 'lost') throw new Error('socket hang up');
      return reply(printify.create, printify.create === 200 ? order : { message: 'failed' });
    }
    if (u.includes('/orders.json')) { const page = Number(/page=(\d+)/.exec(u)?.[1] || 1); return reply(printify.list, { data: printifyOrders.slice((page - 1) * 10, page * 10) }); }
    if (printify.product !== 200) return reply(printify.product, {});
    const p = catalog.find(x => u.includes(x.id));
    return p ? reply(200, p) : reply(404, {});
  };
});

const FOF = '6a7fa2ef91b63b6be306c5d8', HAT = '6a431946030b9049f40d7dc5', CAP = '6a74ff3f66dc31920b0a8001';
const ship = { name: 'Test Shopper', email: 'test@example.com', address1: '1 Test St', city: 'Miami', state: 'FL', zip: '33101', country: 'US' };
const attemptId = '11111111-2222-3333-4444-555555555555';
const call = async (body, host = 'christos.fashion') => {
  const r = await pay.handler({ httpMethod: 'POST', headers: { host, 'user-agent': 'UA', 'x-nf-client-connection-ip': '203.0.113.9' }, body: JSON.stringify({ shipping: ship, attemptId, ...body }) });
  return { code: r.statusCode, body: JSON.parse(r.body) };
};
const item = (productId, variantId, quantity = 1, extra = {}) => ({ productId, variantId, quantity, ...extra });

test('production checkout is paused by default before any Stripe or Printify call; test previews still work', async () => {
  delete process.env.CHRISTOS_CHECKOUT_ENABLED;
  const cfg = require('../netlify/functions/public-config');
  for (const host of ['christos.fashion', 'www.christos.fashion', 'christfashion.netlify.app']) {
    const response = await call({ items: [item(HAT, 84650)] }, host);
    assert.equal(response.code, 503, host);
    assert.equal(response.body.code, 'checkout_paused', host);
    assert.equal(JSON.parse((await cfg.handler({ headers: { host } })).body).checkoutPaused, true, host);
  }
  assert.equal(creates.length, 0);
  assert.equal((await call({ items: [item(HAT, 84650)] }, 'deploy-preview-5--christfashion.netlify.app')).code, 200);
  assert.equal(creates.length, 1);
  process.env.STRIPE_SECRET_KEY = 'sk_live_fake';
  assert.equal((await call({ items: [item(HAT, 84650)] }, 'deploy-preview-5--christfashion.netlify.app')).code, 403);
  assert.equal(creates.length, 1);
});

test('checkout stays paused in production until sales tax is set up too', async () => {
  const cfg = require('../netlify/functions/public-config');
  for (const mode of [undefined, '', 'none', 'true']) {
    if (mode === undefined) delete process.env.CHRISTOS_SALES_TAX; else process.env.CHRISTOS_SALES_TAX = mode;
    assert.equal((await call({ items: [item(HAT, 84650)] })).code, 503, String(mode));
    assert.equal(JSON.parse((await cfg.handler({ headers: { host: 'christos.fashion' } })).body).checkoutPaused, true, String(mode));
  }
  assert.equal(creates.length, 0); assert.equal(tax.calls.length, 0);
});

test('Florida tax is added on its own line, stored apart, and never charged twice', async () => {
  tax.rate = 0.07;
  const quote = await call({ items: [item(HAT, 84650)], quoteOnly: true });
  assert.deepEqual(quote.body, { subtotalCents: 2331, shippingCents: 599, taxCents: 205, totalCents: 3135 });
  assert.equal(creates.length, 0, 'a quote creates no payment');
  const paid = await call({ items: [item(HAT, 84650)] });
  assert.equal(paid.body.totalCents, 3135); assert.equal(creates[0].params.amount, 3135);
  assert.equal(creates[0].params.metadata.sales_tax, 205);
  await call({ items: [item(HAT, 84650)] });
  assert.equal(intents.size, 1, 'a retry reuses the same payment even though the tax was looked up again');
  const georgia = await call({ items: [item(HAT, 84650)], shipping: { ...ship, state: 'GA', zip: '30301' }, quoteOnly: true });
  assert.equal(georgia.body.taxCents, 0);
  const sent = tax.calls[0];
  assert.equal(sent.line_items[0].tax_code, 'txcd_30011000'); assert.equal(sent.shipping_cost.amount, 599); assert.equal(sent.customer_details.address.postal_code, '33101');
});

test('no charge when tax cannot be worked out or does not add up', async () => {
  tax.down = true; assert.equal((await call({ items: [item(HAT, 84650)] })).body.code, 'tax_unavailable');
  tax.down = false; tax.wrongTotal = true; assert.equal((await call({ items: [item(HAT, 84650)] })).body.code, 'tax_unavailable');
  assert.equal(creates.length, 0);
});

test('price, currency and shipping come from the server, whatever the browser sends', async () => {
  const r = await call({ items: [item(HAT, 84650, 1, { price: 1, currency: 'jpy' })], shippingCents: 0, totalCents: 1, currency: 'jpy' });
  assert.equal(r.code, 200);
  assert.deepEqual([r.body.subtotalCents, r.body.shippingCents, r.body.totalCents], [2331, 599, 2930]);
  assert.equal(creates[0].params.amount, 2930); assert.equal(creates[0].params.currency, 'usd');
});
test('free shipping starts at exactly $50 of merchandise', async () => {
  assert.equal((await call({ items: [item(HAT, 84650, 2)] })).body.shippingCents, 599);   // $46.62
  assert.equal((await call({ items: [item(HAT, 84650, 3)] })).body.shippingCents, 0);     // $69.93
});
test('sold-out, unknown and malformed items are refused', async () => {
  const gone = await call({ items: [item(CAP, 288226)] });
  assert.equal(gone.code, 409); assert.equal(gone.body.code, 'item_unavailable'); assert.equal(gone.body.variantId, 288226);
  assert.equal((await call({ items: [item(FOF, 1)] })).code, 409);
  assert.equal((await call({ items: [item('../orders', 1)] })).code, 400);
  assert.equal((await call({ items: [item(FOF, '1 OR 1')] })).code, 400);
  assert.equal((await call({ items: [] })).code, 400);
  assert.equal(creates.length, 0);
});
test('quantity is refused, never silently changed', async () => {
  for (const q of [0, -1, 1.5, 11, 99, 'x', null]) assert.equal((await call({ items: [item(HAT, 84650, q)] })).code, 400, String(q));
  assert.equal((await call({ items: [item(HAT, 84650, 6), item(HAT, 84650, 6)] })).code, 400);
  assert.equal((await call({ items: [item(HAT, 84650, 10)] })).body.subtotalCents, 23310);
});
test('oversized carts are refused, never trimmed', async () => {
  const tees = catalog[0].variants.map(v => item(FOF, v.id));
  assert.equal((await call({ items: tees.slice(0, 11) })).body.code, 'too_many_lines');
  assert.equal((await call({ items: Array(60).fill(item(HAT, 84650)) })).code, 400);
  assert.equal((await call({ items: tees.slice(0, 6).map(t => ({ ...t, quantity: 9 })) })).body.code, 'too_many_units');
  assert.equal((await call({ items: tees.slice(0, 5).map(t => ({ ...t, quantity: 10 })) })).code, 200);
  assert.equal((await call({ items: [null] })).code, 400); assert.equal((await call({ items: { 0: item(HAT, 84650) } })).code, 400);
  assert.equal((await call({ items: [item(HAT, 84650)], pad: 'x'.repeat(30000) })).code, 413);
  assert.equal(creates.length, 1);
  assert.ok(creates[0].params.metadata.line_items_v2.length <= 500);
});
test('ten different items fit in Stripe metadata and survive the round trip', async () => {
  const lines = catalog[0].variants.slice(0, 10).map(v => item(FOF, v.id)); const i = await paidIntent(lines); await deliver(i);
  assert.deepEqual(printifyOrders[0].line_items.map(l => l.variant_id), lines.map(l => l.variantId));
});
test('state codes: 50 states and DC only, any case', async () => {
  for (const st of ['ZZ', 'PR', 'AE', 'XX']) assert.equal((await call({ items: [item(HAT, 84650)], shipping: { ...ship, state: st } })).code, 400, st);
  for (const st of ['dc', 'AK', 'hi']) assert.equal((await call({ items: [item(HAT, 84650)], shipping: { ...ship, state: st } })).code, 200, st);
  assert.equal(creates.at(-1).params.shipping.address.state, 'HI');
});
test('address validation', async () => {
  for (const bad of [{ email: 'nope' }, { state: 'Florida' }, { zip: '123' }, { country: 'CA' }, { name: ' ' }, { name: 'x'.repeat(500) }, { city: { a: 1 } }, { address1: 'a\nb' }]) {
    assert.equal((await call({ items: [item(HAT, 84650)], shipping: { ...ship, ...bad } })).code, 400, JSON.stringify(bad));
  }
});
test('retrying the same checkout reuses one payment; changing the bag makes a new one', async () => {
  const a = await call({ items: [item(HAT, 84650)] }), b = await call({ items: [item(HAT, 84650)] });
  assert.equal(a.body.clientSecret, b.body.clientSecret); assert.equal(intents.size, 1);
  await call({ items: [item(HAT, 84650, 2)] }); assert.equal(intents.size, 2);
});
test('a live Stripe key is refused on every preview address', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_live_fake';
  for (const h of ['deploy-preview-3--christfashion.netlify.app', 'christos-3-0--christfashion.netlify.app', 'localhost:8888']) {
    assert.equal((await call({ items: [item(HAT, 84650)] }, h)).code, 403, h);
  }
  assert.equal(creates.length, 0);
  assert.equal((await call({ items: [item(HAT, 84650)] })).code, 200);
});
test('a Printify outage asks the shopper to retry and charges nothing', async () => {
  printify.product = 503;
  assert.equal((await call({ items: [item(HAT, 84650)] })).code, 500); assert.equal(creates.length, 0);
});
test('browser identifiers are stored only with consent', async () => {
  await call({ items: [item(HAT, 84650)], meta: { consent: false, fbp: 'x' } });
  for (const k of ['client_ip', 'client_ua', 'fbp', 'mkt_consent']) assert.equal(creates[0].params.metadata[k], undefined);
  await call({ items: [item(HAT, 84650)], meta: { consent: true, fbp: 'x' } });
  assert.equal(creates[1].params.metadata.mkt_consent, '1');
});

// ── Webhook ──────────────────────────────────────────────────
async function paidIntent(items = [item(HAT, 84650, 2), item(FOF, 103522)]) {
  await call({ items });
  const i = [...intents.values()].at(-1); i.status = 'succeeded'; i.amount_received = i.amount; return i;
}
function deliver(intent, { livemode = true, type = 'payment_intent.succeeded', secret = SECRET, host = 'christos.fashion', tamper = '' } = {}) {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, livemode, data: { object: intent } });
  const sig = real.webhooks.generateTestHeaderString({ payload, secret });
  return hook.handler({ httpMethod: 'POST', headers: { host, 'stripe-signature': sig }, body: payload + tamper });
}
test('a live payment creates exactly one correct Printify order', async () => {
  const i = await paidIntent();
  assert.equal((await deliver(i)).statusCode, 200);
  assert.equal(printifyOrders.length, 1);
  assert.deepEqual(printifyOrders[0].line_items.map(l => [l.product_id, l.variant_id, l.quantity]), [[HAT, 84650, 2], [FOF, 103522, 1]]);
  assert.equal(printifyOrders[0].external_id, i.id); assert.equal(printifyOrders[0].address_to.zip, '33101');
});
test('repeat deliveries do not print twice, even if the first reply was lost', async () => {
  const i = await paidIntent(); await deliver(i); await deliver(i); await deliver(i);
  assert.equal(printifyOrders.length, 1);
  printifyOrders = []; const j = await paidIntent([item(HAT, 84650)]);
  printify.create = 'lost'; assert.equal((await deliver(j)).statusCode, 500);
  printify.create = 200; assert.equal((await deliver(j)).statusCode, 500, 'too soon to know'); age(j); assert.equal((await deliver(j)).statusCode, 200);
  assert.equal(printifyOrders.length, 1);
});
test('forged or altered events are rejected', async () => {
  const i = await paidIntent();
  assert.equal((await deliver(i, { secret: 'whsec_wrong' })).statusCode, 400);
  assert.equal((await deliver(i, { tamper: ' ' })).statusCode, 400);
  assert.equal(printifyOrders.length, 0);
});
test('failed, canceled, test-mode, preview and unrelated payments never reach Printify', async () => {
  const i = await paidIntent();
  for (const type of ['payment_intent.payment_failed', 'payment_intent.canceled', 'charge.refunded']) assert.equal((await deliver(i, { type })).statusCode, 200);
  assert.equal((await deliver(i, { livemode: false })).statusCode, 200);
  assert.equal((await deliver(i, { host: 'deploy-preview-3--christfashion.netlify.app' })).statusCode, 200);
  assert.equal((await deliver({ id: 'pi_invoice', metadata: {} })).statusCode, 200);
  assert.equal(printifyOrders.length, 0);
});
test('simultaneous deliveries create one order (25 rounds of 6 at once)', async () => {
  for (let round = 0; round < 25; round++) {
    printifyOrders = []; intents.clear(); keys.clear(); const i = await paidIntent([item(HAT, 84650)]);
    const codes = (await Promise.all(Array.from({ length: 6 }, () => deliver(i)))).map(r => r.statusCode);
    assert.equal(printifyOrders.length, 1); assert.ok(codes.includes(200));
    assert.equal((await deliver(i)).statusCode, 200); assert.equal(printifyOrders.length, 1);
  }
});
test('simultaneous retries after a lost reply still leave one order', async () => {
  const i = await paidIntent([item(HAT, 84650)]);
  printify.create = 'lost'; await Promise.all([deliver(i), deliver(i), deliver(i)]); assert.equal(printifyOrders.length, 1);
  printify.create = 200; age(i); await Promise.all([deliver(i), deliver(i), deliver(i)]); assert.equal(printifyOrders.length, 1);
  assert.equal(intents.get(i.id).metadata.fulfillment_state, 'submitted');
});
test('an earlier order is found even with 30 newer ones above it', async () => {
  const i = await paidIntent([item(HAT, 84650)]); printify.create = 'lost'; await deliver(i); printify.create = 200;
  for (let n = 0; n < 30; n++) printifyOrders.unshift({ id: 'other' + n });
  age(i); assert.equal((await deliver(i)).statusCode, 200); assert.equal(printifyOrders.length, 31);
});
test('a refused order is released and can be retried at once', async () => {
  const i = await paidIntent();
  printify.create = 400; assert.equal((await deliver(i)).statusCode, 500);
  assert.equal(intents.get(i.id).metadata.fulfillment_state, 'released');
  printify.create = 200; assert.equal((await deliver(i)).statusCode, 200); assert.equal(printifyOrders.length, 1);
});
test('a server error is treated as unknown: reconcile first, then stop for a person', async () => {
  const i = await paidIntent(); printify.create = 500;
  assert.equal((await deliver(i)).statusCode, 500);
  printify.list = 500; age(i); assert.equal((await deliver(i)).statusCode, 500); printify.list = 200;
  for (let n = 0; n < 4; n++) { age(i); assert.equal((await deliver(i)).statusCode, 500); }
  assert.equal(intents.get(i.id).metadata.fulfillment_state, 'needs_review');
  printify.create = 200; age(i); assert.equal((await deliver(i)).statusCode, 500); assert.equal(printifyOrders.length, 0);
});
test('an unknown outcome is never resubmitted, and an order that shows up late is adopted', async () => {
  const i = await paidIntent([item(HAT, 84650)]); printify.create = 'lost'; await deliver(i); printify.create = 200;
  const [hidden] = printifyOrders; printifyOrders = []; // Printify made it but does not list it yet
  for (let n = 0; n < 5; n++) { age(i); assert.equal((await deliver(i)).statusCode, 500); }
  assert.equal(printifyOrders.length, 0); assert.equal(intents.get(i.id).metadata.fulfillment_state, 'needs_review');
  printifyOrders = [hidden]; assert.equal((await deliver(i)).statusCode, 200);
  assert.equal(printifyOrders.length, 1); assert.equal(intents.get(i.id).metadata.printify_order_id, hidden.id);
});
test('a person can release a reviewed payment, and it is sent once', async () => {
  const i = await paidIntent(); printify.create = 500; await deliver(i); age(i); await deliver(i); printify.create = 200;
  intents.get(i.id).metadata.fulfillment_state = 'released';
  await Promise.all([deliver(i), deliver(i)]); assert.equal(printifyOrders.length, 1);
});
test('a Stripe test payment is simulated end to end without contacting Printify', async () => {
  const i = await paidIntent([item(HAT, 84650, 2)]); const before = global.fetch; let calls = 0; global.fetch = async () => { calls++; throw new Error('no network'); };
  for (const host of ['deploy-preview-3--christfashion.netlify.app', 'christos.fashion']) {
    const r = await deliver(i, { livemode: false, host }); assert.equal(r.statusCode, 200);
    if (host.startsWith('deploy')) assert.deepEqual(JSON.parse(r.body).line_items.map(l => [l.variant_id, l.quantity]), [[84650, 2]]);
  }
  global.fetch = before; assert.equal(calls, 0); assert.equal(intents.get(i.id).metadata.fulfillment_state, 'simulated');
  const j = await paidIntent(); process.env.STRIPE_SECRET_KEY = 'sk_live_x';
  assert.equal((await deliver(j, { livemode: false })).statusCode, 200); assert.equal(intents.get(j.id).metadata.fulfillment_state, undefined);
});
test('nothing is sent to Printify if the claim cannot be made', async () => {
  const i = await paidIntent(); stripeDown = true; assert.equal((await deliver(i)).statusCode, 500); assert.equal(printifyOrders.length, 0);
});
test('refunded, underpaid and wrong-currency payments are not fulfilled', async () => {
  const a = await paidIntent(); intents.get(a.id).latest_charge = { refunded: true, amount_refunded: a.amount }; assert.equal((await deliver(a)).statusCode, 200);
  const b = await paidIntent(); assert.equal((await deliver({ ...b, amount_received: 100 })).statusCode, 500);
  const c = await paidIntent(); assert.equal((await deliver({ ...c, currency: 'jpy' })).statusCode, 500);
  assert.equal(printifyOrders.length, 0);
});
test('the success page only gets a purchase for a payment that succeeded', async () => {
  const i = await paidIntent();
  const ask = order => status.handler({ httpMethod: 'GET', queryStringParameters: { order } });
  const ok = await ask(i.id); assert.equal(ok.statusCode, 200);
  assert.equal(JSON.parse(ok.body).value, i.amount / 100); assert.doesNotMatch(ok.body, /@|Miami|33101/);
  assert.equal(JSON.parse(ok.body).testMode, true, 'non-live or unknown mode must not track purchases');
  i.livemode = true; assert.equal(JSON.parse((await ask(i.id)).body).testMode, false);
  const other = { ...i, id: 'pi_unrelated', metadata: {} }; intents.set(other.id, other);
  assert.equal((await ask(other.id)).statusCode, 404, 'other Wavy Sites payments are not Christos orders');
  i.status = 'requires_payment_method'; assert.equal((await ask(i.id)).statusCode, 404);
  assert.equal((await ask('pi_nope')).statusCode, 404); assert.equal((await ask('<script>')).statusCode, 400);
});
test('tracking IDs are served on the live site only', async () => {
  const { handler } = require('../netlify/functions/public-config'); process.env.META_PIXEL_ID = '1';
  const at = async host => JSON.parse((await handler({ headers: { host } })).body).metaPixelId;
  assert.equal(await at('christos.fashion'), '1'); assert.equal(await at('deploy-preview-1--christfashion.netlify.app'), ''); delete process.env.META_PIXEL_ID;
});
test('a taxed order is fulfilled, and ads revenue leaves the tax out', async () => {
  tax.rate = 0.07; const i = await paidIntent([item(HAT, 84650)]);
  assert.equal((await deliver(i)).statusCode, 200); assert.equal(printifyOrders.length, 1);
  i.status = 'succeeded'; i.livemode = true;
  const r = JSON.parse((await status.handler({ httpMethod: 'GET', queryStringParameters: { order: i.id } })).body);
  assert.equal(r.total, 31.35); assert.equal(r.value, 29.3); assert.equal(r.tax, 2.05);
  const short = await paidIntent([item(FOF, 103522)]); short.amount_received -= 1;
  assert.equal((await deliver(short)).statusCode, 500, 'tax counts towards what must be paid');
});
