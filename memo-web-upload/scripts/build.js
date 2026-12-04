#!/usr/bin/env node
/**
 * Build the app into one file that works offline:
 *   dist/memo_local.html  – attach a bill, check it, download the memo (from src/app/*; open by double-click or via npm run dev)
 * Usage: node scripts/build.js [--quiet]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const read = p => fs.readFileSync(path.join(SRC, p), 'utf8');
const b64 = p => fs.readFileSync(path.join(SRC, p)).toString('base64');
// read fresh each build, so the dev server picks up a new version without a restart
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/** the three-screen app (attach · check the bill · download) -> dist/memo_local.html */
function buildApp() {
  let s = read('app/app.html');
  const js = f => read(f).replace(/if \(typeof module !== 'undefined'\) module\.exports = \w+;/, '').replace(/<\/script/g, '<\\/script');
  const jszip = fs.readFileSync(require.resolve('jszip/dist/jszip.min.js'), 'utf8').replace(/<\/script/g, '<\\/script');
  const lh = {};
  for (const k of ['asc', 'ais', 'apns', 'aac', 't1j']) lh[k] = b64('assets/headers/' + k + '.jpg');
  // function replacements: the inserted code may itself contain "$&"-like sequences
  const put = (m, v) => { if (!s.includes(m)) throw new Error('build: marker not found: ' + m); s = s.split(m).join(v); };
  put('__JSZIP__', jszip); put('__FILL_JS__', js('fill.js')); put('__BILL_JS__', js('bill.js')); put('__READER_JS__', js('reader.js'));
  put('__TPL_B64__', b64('template/memo-template.docx')); put('__BRAND_LOGO_B64__', b64('assets/brand-logo.png'));
  put('__LH_JSON__', JSON.stringify(lh)); put('__VERSION__', pkg.version); put('__APP_JS__', js('app/app.js'));
  const left = s.match(/__[A-Z_]{4,}__/); if (left) throw new Error('build: placeholder left: ' + left[0]);
  return s;
}

function build({ quiet = false } = {}) {
  const t0 = Date.now();
  fs.mkdirSync(DIST, { recursive: true });
  const app = buildApp();
  fs.writeFileSync(path.join(DIST, 'memo_local.html'), app);
  if (!quiet) console.log(`built dist/memo_local.html (${(app.length / 1024).toFixed(0)} KB) in ${Date.now() - t0} ms`);
}

module.exports = { build };
if (require.main === module) {
  try { build({ quiet: process.argv.includes('--quiet') }); }
  catch (e) { console.error('✗ ' + e.message); process.exit(1); }
}
