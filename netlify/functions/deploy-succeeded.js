// Netlify event-triggered function: runs automatically after every
// successful deploy. On production deploys it pings IndexNow (Bing, Yandex,
// Seznam, Naver — and through Bing, Copilot/ChatGPT search) with every URL
// in the live sitemap so fresh content is re-crawled within hours instead
// of days. Google does not use IndexNow; Google discovers changes through
// the sitemap + Search Console.
//
// The key file /27351d5824724d8ebcf4a8e63dfa0f1e.txt at the site root proves ownership.
// Never throws: a failed ping must never affect a deploy.
const INDEXNOW_KEY = '27351d5824724d8ebcf4a8e63dfa0f1e';
const HOST = 'christos.fashion';

exports.handler = async (event) => {
  try {
    const body = JSON.parse(event.body || '{}');
    const context = body.payload && body.payload.context;
    if (context && context !== 'production') return { statusCode: 200, body: 'skipped: ' + context };

    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const xml = await fetch('https://' + HOST + '/sitemap.xml', { signal: ctrl.signal }).then(r => r.text());
    const urlList = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map(m => m[1].replace(/&amp;/g, '&'))
      .filter(u => u.startsWith('https://' + HOST + '/') && !/\.(jpg|png|webp)$/.test(u)).slice(0, 10000);
    if (!urlList.length) return { statusCode: 200, body: 'no urls' };

    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: HOST, key: INDEXNOW_KEY, keyLocation: 'https://' + HOST + '/' + INDEXNOW_KEY + '.txt', urlList }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    console.log('IndexNow ping:', res.status, urlList.length + ' urls');
    return { statusCode: 200, body: 'indexnow ' + res.status };
  } catch (err) {
    console.warn('IndexNow ping skipped:', err.message);
    return { statusCode: 200, body: 'skipped' };
  }
};
