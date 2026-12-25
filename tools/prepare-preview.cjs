// Runs as the build command for deploy previews and branch deploys ONLY
// (see netlify.toml). Marks the function bundle as non-production, which
// disables live charges and Printify orders, and keeps previews out of search.
const fs = require('node:fs');
const path = require('node:path');

const context = process.env.CONTEXT || 'preview';
if (context === 'production') {
  console.log('prepare-preview: production build, nothing to do');
  process.exit(0);
}
const root = process.argv[2] || path.join(__dirname, '..');
fs.writeFileSync(path.join(root, 'netlify/lib/deploy-context.json'), JSON.stringify({ context }) + '\n');
fs.writeFileSync(path.join(root, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n');
// robots.txt is left alone: a crawler has to be able to fetch a page to see noindex.
console.log(`prepare-preview: ${context} is noindex, with live payments and fulfillment disabled`);
