// Local stand-in for Netlify: static files, the redirects in netlify.toml and
// the real function code, with Printify, Stripe and form posts faked.
// Nothing here can reach a live service. Usage: node tests/dev-server.cjs [port]
const zlib = require('node:zlib'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { catalog } = require('./fixtures.cjs');
const root = path.join(__dirname, '..');
Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_offline', CHRISTOS_CHECKOUT_ENABLED: 'true', CHRISTOS_SALES_TAX: 'stripe', PRINTIFY_API_KEY: 'fake', PRINTIFY_SHOP_ID: '1', GA4_MEASUREMENT_ID: 'G-TESTONLY', GOOGLE_ADS_ID: 'AW-TESTONLY', GOOGLE_ADS_PURCHASE_LABEL: 'label' });
const state = { intents: new Map(), forms: [], formStatus: 200, creates: 0, testMode: false, taxRate: 0 };
require('stripe');
require.cache[require.resolve('stripe')].exports = () => ({ tax: { calculations: { async create(p) {
  const goods = p.line_items.reduce((n, l) => n + l.amount, 0) + (p.shipping_cost ? p.shipping_cost.amount : 0), due = Math.round(goods * state.taxRate);
  return { id: 'taxcalc_dev', tax_amount_exclusive: due, amount_total: goods + due };
} } }, paymentIntents: {
  async create(p, o) {
    state.creates++;
    const old = [...state.intents.values()].find(i => o && i.key === o.idempotencyKey); if (old) return old;
    const id = 'pi_dev' + (state.intents.size + 1); const i = { id, client_secret: id + '_secret_x', status: 'requires_payment_method', livemode: !state.testMode, key: o && o.idempotencyKey, ...p };
    state.intents.set(id, i); return i;
  },
  async retrieve(id) { const i = state.intents.get(id); if (!i) throw new Error('none'); return i; },
} });
global.fetch = async url => {
  const reply = b => ({ ok: !!b, status: b ? 200 : 404, json: async () => b, text: async () => '' });
  if (String(url).includes('/products.json')) return reply({ data: catalog, last_page: 1 });
  return reply(catalog.find(p => String(url).includes(p.id)));
};
const fn = n => require(`../netlify/functions/${n}.js`).handler;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/json' };
function mockup(src) {
  const m = /\/mockup\/([^/]+)\/(\d+)\/.*camera_label=([\w-]+)/.exec(src) || [];
  const p = catalog.find(x => x.id === m[1]) || catalog[0], v = p.variants.find(x => x.id === Number(m[2])) || p.variants[0];
  const c = p.options.find(o => o.type === 'color').values.find(x => v.options.includes(x.id));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><rect width="800" height="800" fill="#e9e5de"/><rect x="180" y="150" width="440" height="500" rx="40" fill="${c.colors[0]}" stroke="#999" stroke-width="4"/><text x="400" y="400" font-size="44" text-anchor="middle" fill="#C9A84C" font-family="sans-serif">${c.title}</text><text x="400" y="460" font-size="26" text-anchor="middle" fill="#C9A84C" font-family="sans-serif">test mockup · ${m[3] || ''}</text></svg>`;
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); let body = ''; for await (const c of req) body += c;
  // Compress text like the real CDN does, so speed checks mean something.
  const end = res.end.bind(res);
  res.end = b => {
    return end(b && res._gzip ? zlib.gzipSync(b) : b);
  };
  const head = res.writeHead.bind(res);
  res.writeHead = (code, h = {}) => {
    res._gzip = /gzip/.test(req.headers['accept-encoding'] || '') && /text|json|xml|svg/.test(h['Content-Type'] || '');
    return head(code, res._gzip ? { ...h, 'Content-Encoding': 'gzip' } : h);
  };
  const send = (code, type, b) => { res.writeHead(code, { 'Content-Type': type }); res.end(b); };
  if (u.pathname === '/__state') { if (req.method === 'POST') { const s = JSON.parse(body); if (s.intent) state.intents.get(s.intent).status = s.status; if (s.formStatus) state.formStatus = s.formStatus; if (typeof s.testMode === 'boolean') state.testMode = s.testMode; if (typeof s.taxRate === 'number') state.taxRate = s.taxRate; if (typeof s.checkoutPaused === 'boolean') process.env.CHRISTOS_CHECKOUT_ENABLED = s.checkoutPaused ? 'false' : 'true'; if (s.reset) { process.env.CHRISTOS_CHECKOUT_ENABLED = 'true'; state.intents.clear(); state.forms = []; state.creates = 0; state.formStatus = 200; state.testMode = false; state.taxRate = 0; } } return send(200, 'application/json', JSON.stringify({ intents: [...state.intents.values()], forms: state.forms, creates: state.creates })); }
  if (u.pathname === '/.netlify/images') return send(200, 'image/svg+xml', mockup(u.searchParams.get('url')));
  if (req.method === 'POST' && !u.pathname.startsWith('/api/')) { state.forms.push(body); return send(state.formStatus, 'text/html', 'ok'); }
  let name = null, q = Object.fromEntries(u.searchParams);
  if (u.pathname.startsWith('/api/')) name = u.pathname.slice(5);
  else if (u.pathname.startsWith('/products/')) name = 'product-page';
  else if (u.pathname.startsWith('/collections/') || /^\/shop(\.html)?$/.test(u.pathname)) name = 'collection-page';
  else if (u.pathname === '/sitemap.xml') name = 'sitemap'; else if (u.pathname === '/merchant-feed.xml') name = 'merchant-feed';
  if (name) { const r = await fn(name)({ httpMethod: req.method, path: u.pathname, queryStringParameters: q, headers: { ...req.headers, host: 'christos.fashion' }, body }); res.writeHead(r.statusCode, r.headers); return res.end(r.body); }
  let f = path.join(root, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(404, 'text/html', fs.readFileSync(path.join(root, '404.html')));
  send(200, types[path.extname(f)] || 'application/octet-stream', fs.readFileSync(f));
});
server.listen(Number(process.argv[2] || 8899), () => console.log('dev server ready'));
