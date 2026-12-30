// Browser run on a phone and a desktop. Needs Playwright and tests/dev-server.cjs.
const { chromium, devices } = require('playwright'); const assert = require('node:assert/strict'); const fs = require('node:fs');
const B = 'http://localhost:' + (process.env.PORT || 8899), OUT = process.env.OUT || '/tmp/cf-shots'; fs.mkdirSync(OUT, { recursive: true });
const FOF = '/products/faith-over-fear-tee--6a7fa2ef91b63b6be306c5d8';
const STRIPE = `window.__pay={mode:'ok',confirms:[]};window.Stripe=k=>{window.__pk=k;const id=s=>s.split('_secret')[0];const set=(i,s)=>fetch('/__state',{method:'POST',body:JSON.stringify({intent:i,status:s})});return{elements:()=>({create:()=>({mount(s){document.querySelector(s).textContent='[test card field]'},on(){}})}),
 async retrievePaymentIntent(s){const st=await fetch('/__state').then(r=>r.json());return{paymentIntent:{id:id(s),status:st.intents.find(i=>i.id===id(s)).status}}},
 async confirmCardPayment(s){__pay.confirms.push(id(s));if(__pay.mode==='decline')return{error:{type:'card_error',message:'Your card was declined.'}};await set(id(s),'succeeded');if(__pay.mode==='lost')return{error:{type:'api_connection_error',message:'Network lost'}};return{paymentIntent:{id:id(s),status:'succeeded'}}}}};`;
let pass = 0, fail = 0;
(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['phone', devices['iPhone 13']], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
    const { defaultBrowserType, ...ctxOpts } = opts;
    const state = b => fetch(B + '/__state', b ? { method: 'POST', body: JSON.stringify(b) } : {}).then(r => r.json());
    const run = async (name, f, { consent = 'accepted' } = {}) => {
      await state({ reset: 1 });
      const ctx = await browser.newContext(ctxOpts), errors = [];
      await ctx.route(/js\.stripe\.com/, r => r.fulfill({ contentType: 'text/javascript', body: STRIPE }));
      await ctx.route(/googletagmanager|facebook/, r => r.fulfill({ contentType: 'text/javascript', body: '' }));
      await ctx.route(/^https:\/\/images-api\.printify/, r => r.abort());
      if (consent) await ctx.addInitScript(c => localStorage.setItem('cf_analytics_consent_v1', c), consent);
      const page = await ctx.newPage(); page.setDefaultTimeout(8000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
      page.on('response', r => { if (r.status() >= 500 && !page.expect5xx) errors.push(r.status() + ' ' + r.url()); });
      const h = { page, state, errors, ev: n => page.evaluate(n => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === 'event' && a[1] === n).map(a => a[2]), n), shot: n => page.screenshot({ path: `${OUT}/${label}-${n}.png` }) };
      try { await f(h); assert.deepEqual(errors.filter(e => !page.allow || !page.allow.test(e)), []); pass++; console.log(`PASS ${label}: ${name}`); }
      catch (e) { fail++; console.log(`FAIL ${label}: ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); await h.shot('fail-' + name.replace(/\W+/g, '-').slice(0, 40)).catch(() => {}); }
      await ctx.close();
    };
    const colors = p => p.$$eval('#pdp-slides img', a => a.map(i => /mockup\/[^/]+\/(\d+)/.exec(decodeURIComponent(i.src))[1]));
    const pick = (p, t) => p.locator('#pdp-options .variant-btn', { hasText: new RegExp(`^\\s*${t}\\s*$`) }).click();
    const fill = async p => { for (const [k, v] of Object.entries({ 'full-name': 'Test Shopper', email: 't@example.com', address1: '1 Test St', city: 'Miami', state: 'fl', zip: '33101' })) await p.fill('#' + k, v); };
    const bag = async (p, items) => { await p.goto(B + '/404.html'); await p.evaluate(i => localStorage.setItem('cf_cart_v1', JSON.stringify(i)), items); };
    const HAT = { productId: '6a431946030b9049f40d7dc5', variantId: 84650, title: 'Jesus Saves Trucker Hat', variantTitle: 'Black / One size', price: 2331, image: '', quantity: 1 };

    await run('color choice swaps every gallery image before a size is chosen', async ({ page, shot }) => {
      await page.goto(B + FOF); assert.ok((await colors(page)).every(v => v === '103548'));
      await pick(page, 'Black'); assert.ok((await colors(page)).every(v => v === '103520'));
      assert.match(await page.textContent('#product-add'), /Select size/i);
      await pick(page, '3XL'); await shot('pdp-black-3xl');
      assert.match(await page.textContent('#product-add'), /\$35\.55|\$32\.27/); assert.match(page.url(), /variant=\d+/);
      await pick(page, 'Forest'); assert.ok((await colors(page)).every(v => v === '103881'));
    });
    await run('ad landing on a variant shows it once, with no second image download', async ({ page, ev }) => {
      const reqs = []; page.on('request', r => { if (/netlify\/images.*w=(480|800|1100)/.test(r.url()) && r.url().includes('6a7fa2ef91b63b6be306c5d8')) reqs.push(r.url()); });
      await page.goto(B + FOF + '?variant=103522'); await page.waitForTimeout(800);
      assert.equal(await page.textContent('#pdp-price'), '$32.27'); assert.ok((await colors(page)).every(v => v === '103520'));
      assert.equal(new Set(reqs).size <= 2, true, 'image requests: ' + reqs.length);
      const v = await ev('view_item'); assert.equal(v.length, 1); assert.equal(v[0].value, 32.27);
    });
    await run('sold-out cap cannot be bought and says so', async ({ page, shot }) => {
      await page.goto(B + '/products/scripture-is-my-therapy-cap--6a74ff3f66dc31920b0a8001?variant=288226');
      assert.ok(await page.isDisabled('#product-add')); assert.match(await page.textContent('#product-add'), /Out of stock/); assert.match(await page.textContent('#pdp-hint'), /unavailable/); await shot('pdp-soldout');
      await pick(page, 'Ivory'); assert.ok(await page.isEnabled('#product-add'));
    });
    await run('stale variant link explains itself', async ({ page }) => { await page.goto(B + FOF + '?variant=5'); await page.waitForTimeout(300); assert.match(await page.textContent('#pdp-hint'), /no longer offered/); });
    await run('add to bag keeps color image; quantity stops at 10; free shipping at $50', async ({ page, ev, shot }) => {
      await page.goto(B + FOF + '?variant=103522'); await page.click('#product-add'); await page.waitForTimeout(900);
      if (!(await page.locator('#cart-drawer.open').count())) await page.locator('.toast-link').first().click();
      assert.match(await page.textContent('#cart-shipping-note'), /5\.99/);
      assert.match(decodeURIComponent(await page.getAttribute('.cart-item img', 'data-src')), /103520/);
      for (let i = 0; i < 9; i++) await page.click('.cart-qty-btn[data-action=inc]');
      assert.equal(await page.textContent('.cart-qty-value'), '10'); assert.ok(await page.isDisabled('.cart-qty-btn[data-action=inc]')); assert.match(await page.textContent('#cart-shipping-note'), /FREE/);
      await page.waitForTimeout(300); await shot('cart');
      assert.equal((await ev('add_to_cart')).length, 1);
    });
    await run('keyboard only: choose options, add, close the bag with Escape', async ({ page }) => {
      await page.goto(B + FOF); await page.locator('#pdp-options .variant-btn').first().focus();
      await page.keyboard.press('Enter'); assert.equal(await page.locator('#pdp-options .variant-btn[aria-pressed=true]').count(), 1);
      await page.locator('#pdp-options .variant-btn', { hasText: 'XS' }).focus(); await page.keyboard.press('Space');
      await page.focus('#product-add'); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.cf_cart_v1).length), 1); await page.keyboard.press('Escape'); assert.equal(await page.locator('#cart-drawer.open').count(), 0);
    });
    await run('sticky button follows the selected price', async ({ page, shot }) => { await page.goto(B + FOF + '?variant=103522'); await page.waitForTimeout(400); await page.evaluate(() => window.scrollTo(0, 2600)); await page.waitForTimeout(600); assert.equal(await page.getAttribute('#pdp-sticky', 'aria-hidden'), 'false'); assert.equal(await page.textContent('#pdp-sticky-price'), '$32.27'); await shot('sticky'); });
    await run('checkout hold keeps the bag and disables payment on phone and desktop', async ({ page, state, ev }) => {
      await state({ checkoutPaused: true }); await bag(page, [HAT]); await page.goto(B + '/checkout.html');
      await page.waitForSelector('#checkout-error:has-text("Checkout is temporarily paused")');
      assert.ok(await page.isDisabled('#pay-btn'));
      assert.match(await page.textContent('#pay-btn'), /temporarily paused/i);
      assert.equal(await page.locator('#stripe-card-element').textContent(), '');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.cf_cart_v1).length), 1);
      assert.equal((await state()).creates, 0);
      assert.equal((await ev('begin_checkout')).length, 0);
    });
    await run('purchase: one charge, confirmed page, purchase event once', async ({ page, state, ev, shot }) => {
      await bag(page, [HAT]); await page.goto(B + '/checkout.html'); await page.waitForTimeout(300);
      assert.equal(await page.textContent('#pay-amount'), '$29.30'); assert.equal((await ev('begin_checkout')).length, 1); await shot('checkout');
      await page.click('#pay-btn'); assert.equal((await state()).creates, 0, 'blank address must not reach the server');
      await fill(page); await page.click('#pay-btn'); await page.waitForURL(/order-success/); await page.waitForTimeout(1900);
      assert.equal(await page.textContent('#success-title'), 'Thank You!'); await shot('success');
      const p = await ev('purchase'); assert.equal(p.length, 1); assert.equal(p[0].value, 29.3); assert.equal(p[0].transaction_id, 'pi_dev1'); assert.equal(p[0].items[0].item_name, HAT.title);
      assert.doesNotMatch(JSON.stringify(await page.evaluate(() => dataLayer.map(a => Array.from(a)))), /example\.com|Test Shopper|33101/);
      await page.reload(); await page.waitForTimeout(1900); assert.equal((await ev('purchase')).length, 0); assert.equal(await page.evaluate(() => JSON.parse(localStorage.cf_cart_v1).length), 0);
    });
    await run('no sales tax row when tax is not being collected', async ({ page }) => {
      await page.route('**/api/public-config', async route => { const r = await route.fetch(); await route.fulfill({ json: { ...await r.json(), salesTax: false } }); });
      await bag(page, [HAT]); await page.goto(B + '/checkout.html'); await page.waitForSelector('#pay-amount:has-text("$29.30")');
      assert.equal(await page.locator('#summary-tax-row').isVisible(), false);
    });
    await run('sales tax shows before Pay, is charged once, and is left out of ads revenue', async ({ page, state, ev, shot }) => {
      await state({ taxRate: 0.07 }); await bag(page, [HAT]); await page.goto(B + '/checkout.html');
      assert.equal(await page.textContent('#summary-tax'), 'Enter your address');
      await fill(page); await page.locator('#zip').blur(); await page.waitForSelector('#summary-tax:has-text("$2.05")');
      assert.equal(await page.textContent('#pay-amount'), '$31.35'); assert.equal((await state()).creates, 0); await shot('checkout-tax');
      await page.click('#pay-btn'); await page.waitForURL(/order-success/); await page.waitForTimeout(1900);
      assert.equal((await state()).intents[0].amount, 3135); assert.equal((await ev('purchase'))[0].value, 29.3);
    });
    await run('orders closed: said on the page, the top bar and the bag', async ({ page, state, shot }) => {
      await state({ checkoutPaused: true }); await page.goto(B + FOF + '?variant=103522'); assert.match(await page.textContent('.orders-note'), /Orders open soon/);
      await page.waitForSelector('.announce-rotator:has-text("Orders open soon")'); await shot('orders-closed');
      await page.click('#product-add'); await page.waitForTimeout(900);
      if (!(await page.locator('#cart-drawer.open').count())) await page.locator('.toast-link').first().click();
      assert.equal(await page.textContent('.cart-checkout-btn'), 'Checkout opens soon'); assert.equal(await page.getAttribute('.cart-checkout-btn', 'href'), null); await page.waitForTimeout(400); await shot('bag-closed');
    });
    await run('tracking choice never covers the price, the buy button or the tab bar', async ({ page, shot }) => {
      await page.goto(B + FOF + '?variant=103522'); await page.waitForSelector('#cf-consent'); await shot('consent');
      const hits = () => page.evaluate(() => { const c = document.getElementById('cf-consent').getBoundingClientRect(); return ['#pdp-price', '#product-add', 'h1', '.tabbar', '#pdp-sticky'].filter(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== 'hidden' && r.top < innerHeight && r.bottom > 0 && !(r.right <= c.left || r.left >= c.right || r.bottom <= c.top || r.top >= c.bottom); }); });
      assert.deepEqual(await hits(), []);
      await page.evaluate(() => document.getElementById('product-faq').scrollIntoView()); await page.waitForTimeout(900); assert.deepEqual((await hits()).filter(s => s !== 'h1'), []);
      assert.ok((await page.locator('#cf-consent .btn').first().boundingBox()).height >= 44); await page.click('[data-consent=decline]'); assert.equal(await page.locator('#cf-consent').count(), 0);
    }, { consent: null });
    await run('sandbox checkout confirms test mode without recording a purchase', async ({ page, state, ev }) => {
      await state({ testMode: true }); await bag(page, [HAT]); await page.goto(B + '/checkout.html'); await fill(page);
      await page.click('#pay-btn'); await page.waitForURL(/order-success/); await page.waitForTimeout(1900);
      assert.equal(await page.textContent('#success-title'), 'Test payment verified');
      assert.match(await page.textContent('#success-copy'), /No real money was charged/);
      assert.equal((await ev('purchase')).length, 0);
      await page.reload(); await page.waitForTimeout(1900); assert.equal((await ev('purchase')).length, 0);
    });
    await run('declined card, then retry: same payment, one success', async ({ page, state }) => {
      await bag(page, [HAT]); await page.goto(B + '/checkout.html'); await fill(page); await page.evaluate(() => { __pay.mode = 'decline'; });
      await page.click('#pay-btn'); await page.waitForSelector('#checkout-error:has-text("declined")'); assert.ok(await page.isEnabled('#pay-btn'));
      await page.evaluate(() => { __pay.mode = 'ok'; }); await page.click('#pay-btn'); await page.waitForURL(/order-success/); assert.equal((await state()).intents.length, 1);
    });
    await run('connection lost after charge: retry does not charge again', async ({ page, state }) => {
      await bag(page, [HAT]); await page.goto(B + '/checkout.html'); await fill(page); await page.evaluate(() => { __pay.mode = 'lost'; });
      await page.click('#pay-btn'); await page.waitForSelector('#checkout-error:has-text("Network lost")'); await page.click('#pay-btn'); await page.waitForURL(/order-success/);
      const s = await state(); assert.equal(s.creates, 1); assert.equal(s.intents.length, 1);
    });
    await run('changed price is shown and needs a second press', async ({ page, state }) => {
      await bag(page, [{ ...HAT, price: 1000 }]); await page.goto(B + '/checkout.html'); assert.equal(await page.textContent('#pay-amount'), '$15.99'); await fill(page);
      await page.click('#pay-btn'); await page.waitForSelector('#checkout-error:has-text("now $29.30")'); assert.equal(await page.evaluate(() => __pay.confirms.length), 0);
      await page.click('#pay-btn'); await page.waitForURL(/order-success/); assert.equal((await state()).intents[0].amount, 2930);
    });
    await run('sold-out item at checkout is named and can be removed', async ({ page, state }) => {
      await bag(page, [HAT, { productId: '6a74ff3f66dc31920b0a8001', variantId: 288226, title: 'Scripture Is My Therapy Cap', variantTitle: 'Moss / Adjustable', price: 3431, image: '', quantity: 1 }]);
      await page.goto(B + '/checkout.html'); await fill(page); await page.click('#pay-btn'); await page.waitForSelector('#checkout-error:has-text("Scripture Is My Therapy Cap (Moss")');
      assert.equal((await state()).intents.length, 0); await page.click('#edit-bag'); await page.locator('.cart-remove-btn').nth(1).click(); assert.equal(await page.textContent('#pay-amount'), '$29.30');
    });
    await run('success page never claims an unpaid order', async ({ page, ev }) => {
      page.allow = /404/; await page.goto(B + '/order-success.html?order=pi_fake&value=999'); await page.waitForTimeout(1900); assert.match(await page.textContent('#success-title'), /confirming/); assert.equal((await ev('purchase')).length, 0);
      await page.goto(B + '/order-success.html'); assert.equal(await page.textContent('#success-title'), 'No order here');
    });
    await run('group quote form: required fields, validation, lead event, no answers tracked', async ({ page, state, ev, shot }) => {
      await page.goto(B + '/contact.html?topic=wholesale'); assert.ok(await page.isVisible('#bulk-fields')); assert.ok(!(await page.isVisible('#order-fields')));
      await page.fill('#contact-name', 'Test'); await page.fill('#contact-email', 't@example.com'); await page.fill('#contact-message', 'Test'); await page.click('#contact-form button[type=submit]'); assert.equal((await state()).forms.length, 0);
      await page.fill('#bulk-group', 'Grace Church'); await page.fill('#bulk-quantity', '40'); await page.locator('#bulk-fields').scrollIntoViewIfNeeded(); await shot('quote-form');
      await page.click('#contact-form button[type=submit]'); await page.waitForSelector('#form-success', { state: 'visible' });
      const f = (await state()).forms; assert.equal(f.length, 1); assert.match(f[0], /Grace Church/); assert.match(f[0], /name="quantity"\s+40/);
      const l = await ev('generate_lead'); assert.equal(l.length, 1); assert.doesNotMatch(JSON.stringify(l), /Grace|example|40/);
    });
    await run('switching topic clears hidden answers; support is not a lead; failure can retry', async ({ page, state, ev }) => {
      page.allow = /Contact form failed/; page.expect5xx = true;
      await page.goto(B + '/contact.html?topic=wholesale'); await page.fill('#bulk-group', 'Secret'); await page.selectOption('#contact-subject', 'order');
      await page.fill('#contact-name', 'T'); await page.fill('#contact-email', 't@example.com'); await page.fill('#contact-message', 'Hi'); await state({ formStatus: 500 });
      await page.click('#contact-form button[type=submit]'); await page.waitForSelector('#form-error:not([hidden])'); await state({ formStatus: 200 }); await page.click('#contact-form button[type=submit]'); await page.waitForSelector('#form-success', { state: 'visible' });
      assert.doesNotMatch((await state()).forms.at(-1), /Secret|group_name/); assert.equal((await ev('generate_lead')).length, 0);
    });
    await run('newsletter is its own event; list view and product click are tracked', async ({ page, ev, shot }) => {
      await page.goto(B + '/shop.html'); await page.waitForTimeout(500); await shot('shop'); await page.locator('#collection-grid').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
      const l = await ev('view_item_list'); assert.equal(l.length, 1); assert.equal(l[0].items.length, 9);
      await page.fill('#footer-email', 't@example.com'); await page.click('.footer-submit'); await page.waitForTimeout(400); assert.equal((await ev('newsletter_signup')).length, 1); assert.equal((await ev('generate_lead')).length, 0);
      await page.evaluate(() => document.addEventListener('click', e => e.preventDefault())); await page.locator('.product-card-main-link').first().click(); assert.equal((await ev('select_item')).length, 1);
    });
    await run('delayed analytics config emits one populated collection list view', async ({ page, ev }) => {
      // Delay the response until the collection module and its observers are ready.
      // The old collection-level analytics-ready listener emitted a second empty list event.
      let release;
      const blocked = new Promise(resolve => { release = resolve; });
      await page.route('**/api/public-config', async route => { await blocked; await route.continue(); });
      try {
        await page.goto(B + '/shop.html');
        await page.waitForFunction(() => Boolean(window.CFEngage));
        await page.locator('#collection-grid').scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
      } finally { release(); }
      await page.waitForFunction(() => (window.dataLayer || []).some(a => a[0] === 'event' && a[1] === 'view_item_list' && a[2]?.items?.length === 9));
      const events = await ev('view_item_list');
      assert.equal(events.length, 1, 'one populated list event only');
      assert.equal(events[0].item_list_name, 'Shop All');
      assert.equal(events[0].items.length, 9);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.locator('#collection-grid').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      assert.equal((await ev('view_item_list')).length, 1, 'revisiting the list does not repeat the event');
    });
    await run('declining tracking loads no tag and sends nothing', async ({ page }) => { const ext = []; page.on('request', r => { if (/google|facebook/.test(r.url())) ext.push(r.url()); }); await page.goto(B + FOF); await page.waitForTimeout(700); assert.deepEqual(ext, []); assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined'); }, { consent: 'declined' });
    await run('every page: no script error, no sideways scroll, one H1, images have alt', async ({ page, shot }) => {
      for (const u of ['/', '/shop.html', '/collections/therapy', '/collections/christian-hats', FOF, '/about.html', '/faq.html', '/contact.html', '/shipping.html', '/returns.html', '/privacy.html', '/terms.html', '/guides/', '/guides/faith-over-fear-meaning.html', '/checkout.html', '/404.html']) {
        await page.goto(B + u); await page.waitForTimeout(250);
        const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h1: [...document.querySelectorAll('h1')].filter(e => e.offsetParent).length, alt: document.querySelectorAll('img:not([alt])').length, broken: [...document.images].filter(i => i.complete && !i.naturalWidth && !i.hidden && i.getAttribute('src')).map(i => i.src) }));
        assert.ok(r.over <= 1, `${u} overflows by ${r.over}`); assert.equal(r.h1, 1, `${u} has ${r.h1} H1`); assert.equal(r.alt, 0, u); assert.deepEqual(r.broken, [], u); if (u === '/') await shot('home');
      }
    });
  }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
