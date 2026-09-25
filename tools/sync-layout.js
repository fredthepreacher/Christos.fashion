#!/usr/bin/env node
// Injects the shared chrome from netlify/lib/layout.js into every static
// HTML page, between marker comments:
//   <!-- cf:head -->…<!-- /cf:head -->                 fonts, css, icons
//   <!-- cf:social {"title":…} -->…<!-- /cf:social -->  OG/Twitter meta
//   <!-- cf:header home -->…<!-- /cf:header -->         header + tab bar
//   <!-- cf:footer Source label -->…<!-- /cf:footer --> footer
// Usage:  node tools/sync-layout.js        (rewrites files in place)
//         node tools/sync-layout.js --check (exit 1 if anything is stale)
const fs = require('fs');
const path = require('path');
const L = require('../netlify/lib/layout.js');

const ROOT = path.join(__dirname, '..');
const check = process.argv.includes('--check');
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    if (['node_modules', '.git', 'netlify', 'tools', '_relay', '_relay2', '_to_delete'].includes(f)) continue;
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.html')) files.push(p);
  }
})(ROOT);

let stale = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  let out = src
    .replace(/<!-- cf:head -->[\s\S]*?<!-- \/cf:head -->/g, () => `<!-- cf:head -->\n${L.headAssets()}\n<!-- /cf:head -->`)
    .replace(/<!-- cf:social (\{[\s\S]*?\}) -->[\s\S]*?<!-- \/cf:social -->/g, (m, json) => `<!-- cf:social ${json} -->\n${L.socialMeta(JSON.parse(json))}\n<!-- /cf:social -->`)
    .replace(/<!-- cf:header ?([a-z]*) -->[\s\S]*?<!-- \/cf:header -->/g, (m, key) => `<!-- cf:header ${key} -->\n${L.header(key)}\n<!-- /cf:header -->`)
    .replace(/<!-- cf:footer ?(.*?) -->[\s\S]*?<!-- \/cf:footer -->/g, (m, source) => `<!-- cf:footer ${source} -->\n${L.footer(source)}\n<!-- /cf:footer -->`);
  if (out !== src) {
    stale++;
    if (!check) fs.writeFileSync(file, out);
    console.log((check ? 'stale: ' : 'updated: ') + path.relative(ROOT, file));
  }
}
if (check && stale) process.exit(1);
console.log(`${files.length} pages scanned, ${stale} ${check ? 'stale' : 'updated'}.`);
