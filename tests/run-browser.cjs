// Starts the fake local server, runs the browser suite and the SEO crawl, then
// stops it.
const { spawn } = require('node:child_process');
const path = require('node:path');
const port = process.env.PORT || '8899';
const server = spawn(process.execPath, [path.join(__dirname, 'dev-server.cjs'), port], { stdio: ['ignore', 'pipe', 'inherit'] });
server.on('exit', code => { if (code) process.exit(code); });
server.stdout.once('data', () => {
  const run = spawn(process.execPath, [path.join(__dirname, 'browser.cjs')], { stdio: 'inherit', env: { ...process.env, PORT: port } });
  run.on('exit', code => {
    if (code) { server.kill(); process.exit(code); }
    spawn(process.execPath, [path.join(__dirname, 'seo.cjs')], { stdio: 'inherit', env: { ...process.env, PORT: port } })
      .on('exit', c => { server.kill(); process.exit(c ?? 1); });
  });
});
