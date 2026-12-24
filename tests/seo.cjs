// Crawls the local site: every sitemap page and every internal link.
// Usage: node tests/dev-server.cjs & node tests/seo.cjs
const B = 'http://localhost:' + (process.env.PORT || 8899), SITE = 'https://christos.fashion';
const problems = [], titles = new Map(), descs = new Map(), links = new Map();
const get = p => fetch(B + p, { redirect: 'manual' });
const one = (h, re) => (re.exec(h) || [])[1];
const dec = s => s && s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
(async () => {
  const sm = await (await get('/sitemap.xml')).text();
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => dec(m[1])).filter(u => !/\.(webp|jpg|png)/.test(u));
  let ld = 0; const types = {};
  for (const u of urls) {
    const p = u.replace(SITE, ''), r = await get(p), h = await r.text(); const bad = m => problems.push(`${p}: ${m}`);
    if (r.status !== 200) { bad('status ' + r.status); continue; }
    const t = dec(one(h, /<title>([^<]*)</)), d = dec(one(h, /<meta name="description" content="([^"]*)"/)), c = one(h, /<link rel="canonical" href="([^"]+)"/);
    if (!t) bad('no title'); else { if (t.length > 70) bad(`title is ${t.length} characters`); titles.set(t, [...(titles.get(t) || []), p]); }
    if (!d) bad('no description'); else descs.set(d, [...(descs.get(d) || []), p]);
    if (c !== u) bad('canonical is ' + c);
    if (/<meta name="robots" content="[^"]*noindex/.test(h)) bad('noindex page in sitemap');
    if ((h.match(/<h1[\s>]/g) || []).length !== 1) bad('H1 count');
    if (!/property="og:image"/.test(h)) bad('no og:image');
    for (const m of h.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      try { const j = JSON.parse(m[1]); ld++; (j['@graph'] || [j]).forEach(n => { types[n['@type']] = (types[n['@type']] || 0) + 1; }); if (/aggregateRating|"Review"/.test(m[1])) bad('review markup'); } catch { bad('broken JSON-LD'); }
    }
    for (const m of h.matchAll(/(?:href|src)="(\/[^"#?]*|[a-z][\w\-/]*\.html)[^"]*"/g)) { const l = m[1].startsWith('/') ? m[1] : new URL(m[1], B + p).pathname; if (!links.has(l)) links.set(l, p); }
  }
  for (const [l, from] of links) { const r = await get(l); if (r.status >= 400) problems.push(`${from}: broken link ${l} (${r.status})`); else if (r.status >= 300) problems.push(`${from}: link redirects ${l}`); }
  for (const [n, m] of [['title', titles], ['description', descs]]) for (const [k, v] of m) if (v.length > 1) problems.push(`same ${n} on ${v.join(', ')}`);
  for (const p of ['/checkout.html', '/order-success.html', '/404.html']) if (!/noindex/.test(await (await get(p)).text())) problems.push(p + ': should be noindex');
  if ((await get('/nope')).status !== 404) problems.push('missing page is not a 404');
  console.log(`${urls.length} pages, ${links.size} internal links and files, ${ld} JSON-LD blocks`, types);
  console.log(problems.length ? problems.join('\n') : 'no problems'); process.exit(problems.length ? 1 : 0);
})();
