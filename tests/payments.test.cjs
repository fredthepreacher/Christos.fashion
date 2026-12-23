// Checkout and webhook behaviour. No network: Stripe API calls and Printify
// are in-memory fakes. Webhook signatures use the real Stripe library.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { catalog } = require('./fixtures.cjs');

const RealStripe = require('stripe');
const real = new RealStripe('sk_test_offline');
let intents, creates, printifyOrders, printify;
const fakeStripe = () => ({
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
    async retrieve(id) { const i = intents.get(id); if (!i) throw new Error('No such payment_intent'); return i; },
    async update(id, { metadata }) { Object.assign(intents.get(id).metadata, metadata); return intents.get(id); },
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
  intents = new Map(); creates = []; printifyOrders = []; printify = { create: 200, list: 200, product: 200 };
  process.env.STRIPE_SECRET_KEY = 'sk_test_offline';
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    assert.ok(u.startsWith('https://api.printify.com/'), 'unexpected network call: ' + u);
    const reply = (code, body) => ({ ok: code < 300, status: code, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.includes('/orders.json') && opts.method === 'POST') {
      const order = { id: 'ord_' + (printifyOrders.length + 1), ...JSON.parse(opts.body) };
      if (printify.create === 200 || printify.create === 'lost') printifyOrders.unshift(order);
      if (printify.create === 'lost') throw new Error('socket hang up');
      return reply(printify.create, printify.create === 200 ? order : { message: 'failed' });
    }
    if (u.includes('/orders.json')) return reply(printify.list, { data: printifyOrders });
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
test('address validation', async () => {
  for (const bad of [{ email: 'nope' }, { state: 'Florida' }, { zip: '123' }, { country: 'CA' }, { name: ' ' }]) {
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
  printify.create = 200; assert.equal((await deliver(j)).statusCode, 200);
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
test('a Printify failure asks Stripe to retry, and the retry succeeds', async () => {
  const i = await paidIntent();
  printify.create = 500; assert.equal((await deliver(i)).statusCode, 500);
  printify.create = 200; printify.list = 500; assert.equal((await deliver(i)).statusCode, 500);
  printify.list = 200; assert.equal((await deliver(i)).statusCode, 200);
  assert.equal(printifyOrders.length, 1);
});
test('the success page only gets a purchase for a payment that succeeded', async () => {
  const i = await paidIntent();
  const ask = order => status.handler({ httpMethod: 'GET', queryStringParameters: { order } });
  const ok = await ask(i.id); assert.equal(ok.statusCode, 200);
  assert.equal(JSON.parse(ok.body).value, i.amount / 100); assert.doesNotMatch(ok.body, /@|Miami|33101/);
  i.status = 'requires_payment_method'; assert.equal((await ask(i.id)).statusCode, 404);
  assert.equal((await ask('pi_nope')).statusCode, 404); assert.equal((await ask('<script>')).statusCode, 400);
});
