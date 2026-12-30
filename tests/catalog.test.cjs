// Runs every live product and variant through the page, feed and lookup code.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { catalog } = require('./fixtures.cjs');
const { normalizeProduct, publicProduct, findProduct, fetchCatalog } = require('../netlify/lib/catalog');
const productPage = require('../netlify/functions/product-page');
const collectionPage = require('../netlify/functions/collection-page');
const feed = require('../netlify/functions/merchant-feed');

const products = catalog.map(normalizeProduct);
const mockupVariant = url => Number(/\/mockup\/[^/]+\/(\d+)\//.exec(url)[1]);
const get = (path, q = {}, host = 'christos.fashion') => productPage.handler({ httpMethod: 'GET', path, queryStringParameters: q, headers: { host } });

before(() => {
  process.env.CHRISTOS_CHECKOUT_ENABLED = 'true'; process.env.CHRISTOS_SALES_TAX = 'stripe';
  process.env.PRINTIFY_API_KEY = 'fixture'; process.env.PRINTIFY_SHOP_ID = 'fixture';
  global.fetch = async () => ({ ok: true, json: async () => ({ data: catalog, last_page: 1 }) });
});

test('all 100 live variants: lead image is the variant’s own color', () => {
  let n = 0;
  products.forEach((p, i) => {
    const colorIds = catalog[i].options.find(o => o.type === 'color').values.map(v => v.id);
    const color = id => catalog[i].variants.find(v => v.id === id).options.find(o => colorIds.includes(o));
    p.variants.forEach(v => {
      n++;
      assert.ok(v.image, `${p.cleanTitle} ${v.title}`);
      v.images.forEach(src => assert.equal(color(mockupVariant(src)), color(v.id), `${p.cleanTitle} ${v.title}`));
    });
  });
  assert.equal(n, 100);
});

test('every variant link renders its image, price and stock before JavaScript', async () => {
  for (const p of products) for (const v of p.variants) {
    const res = await get(p.productUrl, { variant: String(v.id) });
    assert.equal(res.statusCode, 200);
    const label = `${p.cleanTitle} ${v.title}`;
    const price = (v.price / 100).toFixed(2);
    assert.ok(res.body.includes(`product:price:amount" content="${price}"`), label);
    assert.ok(res.body.includes(`id="pdp-price">$${price}<`), label);
    assert.ok(res.body.includes(`id="pdp-sticky-price">$${price}<`), label);
    const first = /id="pdp-slides"[^>]*><figure[^>]*><img[^>]*data-src="([^"]+)"/.exec(res.body)[1].replace(/&amp;/g, '&');
    assert.equal(first, v.image, label);
    const btn = /<button id="product-add"[^>]*>([^<]*)</.exec(res.body);
    if (v.inStock === false) { assert.match(btn[0], /disabled/); assert.equal(btn[1], 'Out of stock'); }
    else { assert.doesNotMatch(btn[0], /disabled/); assert.ok(btn[1].includes(price), label); }
    assert.ok(res.body.includes(`<link rel="canonical" href="https://christos.fashion${p.productUrl}">`));
  }
});

test('structured data parses and each offer matches its variant', async () => {
  for (const p of products) {
    const { body } = await get(p.productUrl);
    const graphs = [...body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => JSON.parse(m[1])['@graph'] || []);
    const node = graphs.find(n => ['Product', 'ProductGroup'].includes(n['@type']));
    const list = node.hasVariant || [node];
    assert.equal(list.length, p.variants.length);
    p.variants.forEach((v, i) => {
      assert.equal(Number(list[i].offers.price), v.price / 100);
      assert.match(list[i].offers.availability, v.inStock === false ? /OutOfStock/ : /InStock/);
    });
    assert.ok(!JSON.stringify(graphs).match(/aggregateRating|"review"/));
  }
});

test('feed: 98 in-stock items, each price, link and image match the landing page', async () => {
  const { body } = await feed.handler({ httpMethod: 'GET' });
  const items = [...body.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
  assert.equal(items.length, 98);
  const tag = (s, t) => new RegExp(`<${t}>([^<]*)</${t}>`).exec(s)[1].replace(/&amp;/g, '&');
  for (const it of items) {
    const [pid, vid] = tag(it, 'g:id').split('-');
    const p = products.find(x => x.id === pid), v = p.variants.find(x => x.id === Number(vid));
    assert.equal(tag(it, 'g:price'), (v.price / 100).toFixed(2) + ' USD');
    assert.equal(tag(it, 'g:image_link'), v.image);
    assert.equal(tag(it, 'link'), `https://christos.fashion${p.productUrl}?variant=${vid}`);
    assert.notEqual(v.inStock, false);
  }
});

test('the Jesus Saves hat is described as white and black everywhere', async () => {
  const hat = products.find(p => p.id === '6a431946030b9049f40d7dc5');
  assert.equal(hat.variants[0].title, 'White / Black / One size');
  const page = (await get(hat.productUrl)).body; assert.match(page, /comes in White \/ Black/); assert.match(page, /white foam front/);
  assert.match((await feed.handler({ httpMethod: 'GET' })).body, /<g:color>White\/Black<\/g:color>/);
});

test('stale, malformed and unknown links never show the wrong product', async () => {
  const p = products[0];
  const stale = await get(p.productUrl, { variant: '999' });
  assert.equal(stale.statusCode, 200);
  assert.match(stale.body, /That option is no longer offered/);
  assert.match((await get(p.productUrl, { variant: 'abc' })).body, /That option is no longer offered/);
  assert.equal((await get('/products/%ZZ')).statusCode, 404);
  assert.equal((await get('/products/faith-over-fear-tee--000000000000000000000000')).statusCode, 404);
  assert.equal((await get('/products/therapy')).statusCode, 404);
  assert.equal((await get('/products/not-a-thing')).statusCode, 404);
  const legacy = await get('/products/jesus-saves');
  assert.equal(legacy.statusCode, 301);
  assert.equal(legacy.headers.Location, products.find(x => x.slug.startsWith('jesus-saves')).productUrl);
  assert.equal((await collectionPage.handler({ httpMethod: 'GET', path: '/collections/%ZZ', headers: {} })).statusCode, 404);
});

test('previews are noindex, production is indexable', async () => {
  const p = products[0];
  assert.match((await get(p.productUrl)).headers['X-Robots-Tag'], /^index/);
  assert.match((await get(p.productUrl, {}, 'deploy-preview-1--christfashion.netlify.app')).headers['X-Robots-Tag'], /^noindex/);
  assert.match((await collectionPage.handler({ httpMethod: 'GET', path: '/shop.html', headers: { host: 'x--christfashion.netlify.app' } })).headers['X-Robots-Tag'], /^noindex/);
});

test('browser payload keeps every gallery without repeating it per size', () => {
  products.forEach(p => {
    const pub = publicProduct(p);
    pub.variants.forEach((v, i) => { assert.deepEqual(pub.galleries[v.gallery], p.variants[i].images); assert.equal(v.images, undefined); });
  });
  assert.equal(publicProduct(products[0]).galleries.length, 7);
  assert.ok(findProduct(products, products[0].slug));
});

test('a Printify outage serves the last good catalog, not an empty shop', async () => {
  await fetchCatalog(process.env);
  const ok = global.fetch;
  global.fetch = async () => ({ ok: false, status: 500, text: async () => 'down' });
  assert.equal((await fetchCatalog(process.env, { noCache: true })).length, 9);
  global.fetch = ok;
});

test('while checkout is closed, no page or feed says in stock, and shoppers are told', async () => {
  process.env.CHRISTOS_CHECKOUT_ENABLED = 'false';
  try {
    for (const p of products) {
      const { body } = await get(p.productUrl);
      assert.doesNotMatch(body, /schema\.org\/InStock|content="in stock"/, p.cleanTitle);
      assert.match(body, /Orders open soon/, p.cleanTitle);
    }
    const f = (await feed.handler({ httpMethod: 'GET', headers: { host: 'christos.fashion' } })).body;
    assert.doesNotMatch(f, />in_stock</); assert.equal(f.match(/>out_of_stock</g).length, 98);
  } finally { process.env.CHRISTOS_CHECKOUT_ENABLED = 'true'; }
  assert.doesNotMatch((await get(products[0].productUrl)).body, /Orders open soon/);
});

test('size chart follows the real blank and disappears when it does not match', async () => {
  const { sizeChartFor, SIZE_CHARTS } = require('../netlify/lib/size-charts');
  for (const c of Object.values(SIZE_CHARTS)) {
    const rows = Object.values(c.sizes);
    rows.slice(1).forEach((r, i) => assert.ok(r[0] > rows[i][0] && r[1] > rows[i][1], 'sizes grow'));
  }
  assert.deepEqual(sizeChartFor({ blueprintId: 1382 }, ['M']).rows, [{ size: 'M', width: 20.75, length: 27.75 }]);
  assert.equal(sizeChartFor({ blueprintId: 6 }, ['XS', 'S']), null, 'a size the blank does not come in');
  assert.equal(sizeChartFor({ blueprintId: 999 }, ['M']), null);
  assert.equal(sizeChartFor({}, ['M']), null);
  const tee = products.find(p => p.slug.startsWith('faith-over-fear'));
  assert.match(productPage.renderProductPage({ ...tee, blueprintId: 1382 }, 0, products), /<th scope="row">3XL<\/th><td>28\.75<\/td><td>31\.25<\/td>/);
  assert.doesNotMatch(productPage.renderProductPage({ ...tee, blueprintId: null }, 0, products), /class="size-chart"/);
});

test('descriptions fit in search results and state live sizes and colors', () => {
  for (const p of products) assert.ok(p.seoDescription.length <= 165, `${p.cleanTitle}: ${p.seoDescription.length}`);
  assert.match(products.find(p => p.slug.startsWith('faith-over-fear')).seoDescription, /7 colors, sizes XS–3XL/);
  assert.equal(products.find(p => p.id === '6a43291780b206a88b0fea4f').cleanTitle, 'I Thought It Was Over, God Had Other Plans Tee');
});

test('the renamed testimony tee keeps its old address working', async () => {
  const old = await get('/products/i-thought-it-was-over-god-t-shirt--6a43291780b206a88b0fea4f');
  assert.equal(old.statusCode, 301); assert.match(old.headers.Location, /^\/products\/i-thought-it-was-over-god-had-other-plans-tee--/);
});

// ── Facts shown to shoppers, search engines and assistants ────────
{
  const { normalizeProduct: norm } = require('../netlify/lib/catalog');
  const { productFacts, fabricOf, materialOf } = require('../netlify/lib/facts');
  const { renderProductPage: renderPdp } = require('../netlify/functions/product-page');
  const all = require('./fixtures.cjs').catalog.map(norm);
  const find = t => all.find(p => p.cleanTitle.startsWith(t));

  test('fabric keeps the measured half of the listing line and its color qualifier', () => {
    assert.equal(productFacts(find('Faith Over Fear')).fabric, '100% combed and ring-spun cotton (color-dependent fiber blends), 6.0 oz/yd²');
    assert.equal(productFacts(find('Built by Faith Semi')).fabric, '100% ringspun cotton (varies by color), 4.5 oz');
    assert.equal(productFacts(find('Pray Work')).fabric, 'Medium-weight 100% cotton (solid colors)');
    assert.equal(productFacts(find('Scripture')).fabric, '100% enzyme-washed cotton twill');
    assert.equal(productFacts(find('Jesus Saves')).fabric, '100% polyester foam front with nylon mesh back');
    assert.equal(fabricOf(['Tear-away label', 'A bold look']), null);
  });
  test('one material is declared only when it is true for every color sold', () => {
    assert.equal(productFacts(find('Faith Over Fear')).material, null);
    assert.equal(productFacts(find('Built by Faith Semi')).material, null);
    assert.equal(productFacts(find('Jesus Saves')).material, null);
    assert.equal(productFacts(find('Pray Work')).material, 'Cotton');
    assert.equal(materialOf(['100% cotton (solid colors)'], ['White', 'Heather Grey']), null);
  });
  test('product page facts match its structured data and skip what the listing omits', () => {
    const p = find('Pray Work'), html = renderPdp(p, 0, all);
    assert.match(html, /at a glance<\/caption>/);
    assert.match(html, /<th scope="row">Fabric<\/th><td>Medium-weight 100% cotton/);
    assert.match(html, /"material":"Cotton"/);
    const bare = renderPdp({ ...p, description: 'No features listed.' }, 0, all);
    assert.doesNotMatch(bare, /<th scope="row">Fabric/);
    assert.doesNotMatch(bare, /"material"/);
  });
}

test('collection pages say orders are closed, in the page itself, only while they are', async () => {
  const page = async () => (await collectionPage.handler({ httpMethod: 'GET', path: '/collections/christian-shirts', queryStringParameters: {}, headers: { host: 'christos.fashion' } })).body;
  assert.doesNotMatch(await page(), /Orders open soon/);
  process.env.CHRISTOS_CHECKOUT_ENABLED = 'false';
  try {
    const body = await page();
    assert.match(body, /class="orders-note"><strong>Orders open soon/);
    assert.match(body, /"name":"Can I order right now\?"/);
  } finally { process.env.CHRISTOS_CHECKOUT_ENABLED = 'true'; }
});

test('a design that shares a guide links to its own section, and the section exists', () => {
  const fs = require('node:fs'), path = require('node:path');
  for (const m of require('../netlify/lib/meanings').MEANINGS) {
    const [file, anchor] = m.guide.split('#');
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    if (anchor) assert.ok(html.includes(`id="${anchor}"`), m.guide);
  }
});
