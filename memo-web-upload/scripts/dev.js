#!/usr/bin/env node
/**
 * Dev server: builds dist/, serves it on http://localhost:5173 and reloads the browser when src/ changes.
 * Editing src/template/build-template.js or src/assets/* also rebuilds the Word template first.
 * Usage: npm run dev   (PORT=8080 npm run dev to change the port)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const PORT = +process.env.PORT || 5173;
const clients = new Set();
let lastError = null;

const RELOAD = `<script>(()=>{const es=new EventSource('/__reload');es.onmessage=e=>{if(e.data==='reload')location.reload()};})()</script>`;
const errorPage = msg => `<!DOCTYPE html><meta charset="utf-8"><title>Build error</title><body style="font:15px/1.5 system-ui;padding:32px;color:#b42318">
<h2>Build failed</h2><pre style="white-space:pre-wrap;background:#fef3f2;padding:16px;border-radius:8px">${msg.replace(/</g, '&lt;')}</pre><p>Fix the file and save; this page reloads by itself.</p>${RELOAD}`;

function rebuild(reason) {
  try {
    if (reason && /^(template[\\/]build-template\.js|assets[\\/])/.test(reason)) {
      execFileSync(process.execPath, [path.join(SRC, 'template', 'build-template.js')], { stdio: 'inherit' });
    }
    // load build.js fresh each time, so edits to the build script apply without restarting
    delete require.cache[require.resolve('./build')];
    require('./build').build({ quiet: true });
    lastError = null;
    console.log(`${new Date().toLocaleTimeString()}  rebuilt${reason ? ' (' + reason + ')' : ''}`);
  } catch (e) {
    lastError = e.message || String(e);
    console.error(`${new Date().toLocaleTimeString()}  ✗ ${lastError}`);
  }
  for (const res of clients) res.write('data: reload\n\n');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__reload') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write('retry: 1000\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return;
  }
  if (lastError) { res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(errorPage(lastError)); }
  const name = url === '/' ? 'memo_local.html' : url.replace(/^\/+/, '');
  const file = path.join(DIST, name);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (ext === '.html') return res.end(fs.readFileSync(file, 'utf8').replace(/<\/body>(?![\s\S]*<\/body>)/, RELOAD + '</body>'));
  fs.createReadStream(file).pipe(res);
});

rebuild();
let timer = null, pending = null;
fs.watch(SRC, { recursive: true }, (_ev, file) => {
  if (!file || /memo-template\.docx$|~$|\.swp$/.test(file)) return;
  pending = file; clearTimeout(timer); timer = setTimeout(() => rebuild(pending), 150);
});
server.listen(PORT, () => {
  console.log(`\n  ASCG Memo Builder dev server\n  app   http://localhost:${PORT}/\n\n  watching src/ — save a file to rebuild and reload\n`);
});
