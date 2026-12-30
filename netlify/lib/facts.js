// ============================================================
// Plain product facts (fabric, fit, sizes, colors), read from the live Printify
// listing. Product pages, collection tables, structured data and the merchant
// feed all use these, so the numbers a shopper reads, a search engine indexes
// and an assistant quotes are the same.
//
// Nothing here is guessed: a fact the listing doesn't state is left out.
// ============================================================
const { SIZE_CHARTS } = require('./size-charts');

// Printify descriptions arrive as HTML with a "Product features" list.
// Split them into readable paragraphs, bullets and care lines.
function descriptionParts(html) {
  const text = String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>|<\/li>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const bullet = l => /^[-•·]/.test(l);
  const strip = l => l.replace(/^[-•·]\s*/, '');
  const careAt = lines.findIndex(l => /^care instructions:?$/i.test(l));
  const main = careAt === -1 ? lines : lines.slice(0, careAt);
  const care = careAt === -1 ? [] : lines.slice(careAt + 1).filter(bullet).map(strip);
  const paras = main.filter(l => !bullet(l) && !/^product features:?$/i.test(l));
  return { paras: paras.slice(0, 4), bullets: main.filter(bullet).map(strip).slice(0, 10), care };
}

function optionGroup(product, kind) {
  return (product.options || []).find(o => String((o.type || '') + ' ' + (o.name || '')).toLowerCase().includes(kind)) || null;
}
function optionValues(product, kind) {
  const g = optionGroup(product, kind);
  return g ? g.values.map(v => v.title) : [];
}

const FIBER = /\b(cotton|polyester|nylon|twill)\b/i;
const WEIGHT = /(\d+(?:\.\d+)?)\s*(oz(?:\/yd²)?|g\/m²)/i;

// "100% ring-spun cotton (lightweight 153 g/m²) for a soft, smooth hand" keeps
// the measurable half and the qualifier next to it, and drops the sales half.
function fabricOf(bullets) {
  const line = bullets.find(b => /\d+%/.test(b) && FIBER.test(b)) || bullets.find(b => FIBER.test(b));
  if (!line) return null;
  let text = line.replace(/\s+for\s+[^()]*$/i, '').replace(/\s+with\s+[^()]*$/i, m => (FIBER.test(m) ? m : '')).replace(/\s*[—–].*$/, '').replace(/[.;,]\s*$/, '').replace(/^(?:made (?:from|of|with)|crafted (?:from|of))\s+/i, '').trim();
  if (!FIBER.test(text)) return null;
  // The weight often sits on a line of its own.
  if (!WEIGHT.test(text)) {
    const w = bullets.map(b => WEIGHT.exec(b)).find(Boolean);
    if (w) text += `, ${w[0]}`;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// A single material name for structured data. Only when the listing states it for
// every color this product sells: "varies by color" or a blend stays unstated.
function materialOf(bullets, colors) {
  const line = bullets.find(b => /100%/.test(b) && /\bcotton\b/i.test(b));
  if (!line || /blend|varies|color-dependent|depend/i.test(line)) return null;
  if (/solid colors?/i.test(line) && colors.some(c => /heather|ash|sport|antique/i.test(c))) return null;
  return 'Cotton';
}

function fitOf(product, bullets) {
  const chart = SIZE_CHARTS[product.blueprintId];
  if (chart) return chart.short;
  if (product.category === 'hats') return 'Adjustable closure';
  return /semi-?fitted/i.test([product.cleanTitle, ...bullets].join(' ')) ? 'Semi-fitted' : null;
}

function sizeRange(sizes) {
  if (!sizes.length) return null;
  if (sizes.length === 1) return /^(one[\s-]?size|adjustable|osfm)/i.test(sizes[0]) ? 'One size' : sizes[0];
  return `${sizes[0]}–${sizes[sizes.length - 1]}`;
}

function productFacts(product) {
  const { bullets } = descriptionParts(product.description);
  const colors = optionValues(product, 'color');
  const sizes = optionValues(product, 'size');
  return {
    fabric: fabricOf(bullets),
    material: materialOf(bullets, colors),
    fit: fitOf(product, bullets),
    sizes, colors,
    sizeRange: sizeRange(sizes) || (product.category === 'hats' ? 'One size' : null),
  };
}

module.exports = { descriptionParts, optionGroup, optionValues, productFacts, fabricOf, materialOf };
