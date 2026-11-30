// Regenerates the README visuals in docs/assets/:
//   social-preview.png  1280x640, rendered by okproof's own Chrome driver
//   demo.svg            an animated terminal replaying the demo's real output
//
// Run `npm run build` first, then `node scripts/make-assets.mjs`. It needs Node 22
// and a local Chrome, Chromium or Edge (set OKPROOF_CHROME if none is found). No
// network, no model, no dependencies.
//
// The terminal text is the output of `npm run demo` (see examples/demo/README.md).
// Before drawing it, the script checks that every criterion line matches the
// committed ledger in examples/demo/out/ledger-101.md, so the SVG cannot drift
// from the real demo without this script failing.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs', 'assets');
mkdirSync(outDir, { recursive: true });

// ---- the real demo output ---------------------------------------------------
const CRITERIA = [
  ['met', '101.1', 'A user can add a note and see it in the list'],
  ['met', '101.2', 'Notes over 140 characters show an error and are not saved'],
  ['met', '101.3', 'A user can delete a note'],
  ['FAILED', '101.4', 'Notes are still there after a page reload'],
  ['untested', '101.5', 'A user can export notes as a text file'],
];

const ledger = readFileSync(join(root, 'examples', 'demo', 'out', 'ledger-101.md'), 'utf8');
for (const [, id, text] of CRITERIA) {
  if (!ledger.includes(`${id} ${text}`)) throw new Error(`ledger-101.md no longer contains "${id} ${text}"; update make-assets.mjs from a fresh \`npm run demo\``);
}
if (!ledger.includes('Not proven: 3 of 5 criteria met.')) throw new Error('ledger-101.md headline changed; update make-assets.mjs');

const HEADLINE = '3 met · 1 failed · 1 untested';

// ---- demo.svg ---------------------------------------------------------------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BAR = '='.repeat(64);
// [text, class, seconds-at-which-the-line-appears]
const lines = [
  ['$ npm run demo', 'cmd', 0.3],
  ['1. Running the browser tests (node:test, junit reporter, okproof driver)...', 'dim', 1.6],
  ['2. Verifier on criterion 101.4 (scripted, no model API), then replay in a fresh browser...', 'dim', 2.8],
  ['   verdict: refuted; 1 finding(s) confirmed by replay', 'dim', 3.8],
  ['3. okproof ingest, then okproof gate...', 'dim', 4.6],
  ['', 'dim', 5.0],
  [BAR, 'dim', 5.2],
  ['  Agent says: Done (5/5)', 'claim', 5.4],
  [`  okproof: ${HEADLINE} — NOT PROVEN`, 'head', 6.6],
  [BAR, 'dim', 6.8],
  ...CRITERIA.map(([v, id, t], i) => [`  ${v.padEnd(9)} ${id}  ${t}`, v, 7.2 + i * 0.5]),
  [BAR, 'dim', 9.9],
  ['Gate: exit 1 (merge blocked)', 'bad', 10.4],
];
const TOTAL = 15; // seconds per loop
const LH = 22;
const W = 900;
const H = 56 + lines.length * LH + 20;
const pct = (s) => ((s / TOTAL) * 100).toFixed(2);
let css = '';
let body = '';
lines.forEach(([text, cls, at], i) => {
  const a = pct(at);
  const b = pct(at + 0.15);
  css += `@keyframes k${i}{0%,${a}%{opacity:0}${b}%,94%{opacity:1}100%{opacity:0}}.l${i}{animation:k${i} ${TOTAL}s linear infinite}`;
  body += `<text class="t ${cls} l${i}" x="24" y="${56 + i * LH}" xml:space="preserve">${esc(text)}</text>`;
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">okproof demo</title>
<desc id="d">A terminal running npm run demo. The agent says it is done, 5 of 5. okproof reports 3 met, 1 failed, 1 untested: not proven.</desc>
<style>
.t{font:14px ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;white-space:pre}
.cmd{fill:#e6edf3;font-weight:700}.dim{fill:#8b949e}.claim{fill:#d29922}.head{fill:#f0f6fc;font-weight:700}
.met{fill:#3fb950}.FAILED{fill:#f85149;font-weight:700}.untested{fill:#d29922}.bad{fill:#f85149;font-weight:700}
${css}
@media (prefers-reduced-motion:reduce){.t{animation:none!important;opacity:1!important}}
</style>
<rect width="${W}" height="${H}" rx="10" fill="#0d1117"/>
<rect width="${W}" height="34" rx="10" fill="#161b22"/><rect y="24" width="${W}" height="10" fill="#161b22"/>
<circle cx="22" cy="17" r="6" fill="#ff5f56"/><circle cx="42" cy="17" r="6" fill="#ffbd2e"/><circle cx="62" cy="17" r="6" fill="#27c93f"/>
<text x="${W / 2}" y="22" text-anchor="middle" class="t dim" style="font-size:12px">okproof demo (real output, no model API)</text>
${body}
</svg>
`;
writeFileSync(join(outDir, 'demo.svg'), svg);
console.log('wrote docs/assets/demo.svg', `${(svg.length / 1024).toFixed(1)} KB`);

// ---- social-preview.png (rendered with okproof's own driver) ---------------------
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1280px;height:640px;background:#0d1117;color:#f0f6fc;font-family:"Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 96px;position:relative;overflow:hidden}
body:before{content:"";position:absolute;inset:0;background:radial-gradient(900px 400px at 85% 10%,#1f6feb33,transparent 70%)}
.brand{font:700 40px ui-monospace,Consolas,monospace;color:#3fb950;letter-spacing:-1px;margin-bottom:28px;position:relative}
h1{font-size:68px;line-height:1.1;font-weight:800;letter-spacing:-1.5px;max-width:1040px;position:relative}
h1 span{color:#3fb950}
.sub{margin-top:26px;font-size:28px;color:#8b949e;position:relative}
.pill{margin-top:44px;display:inline-flex;gap:0;font:600 30px ui-monospace,Consolas,monospace;position:relative;border:1px solid #30363d;border-radius:14px;background:#161b22;padding:18px 28px;align-self:flex-start}
.pill b{font-weight:600}.g{color:#3fb950}.r{color:#f85149}.y{color:#d29922}.d{color:#6e7681;padding:0 16px}
</style><body>
<div class="brand">okproof</div>
<h1>Your agent says it's done.<br><span>okproof proves it.</span></h1>
<div class="sub">Acceptance criteria in, evidence out. Zero runtime dependencies.</div>
<div class="pill"><b class="g">3 met</b><span class="d">·</span><b class="r">1 failed</b><span class="d">·</span><b class="y">1 untested</b></div>
</body>`;
const tmp = mkdtempSync(join(tmpdir(), 'okproof-assets-'));
const htmlPath = join(tmp, 'social.html');
writeFileSync(htmlPath, html);
const { Browser } = await import(pathToFileURL(join(root, 'dist', 'src', 'driver', 'index.js')).href);
const browser = await Browser.launch();
try {
  const page = await browser.newPage();
  await page.setViewport(1280, 640);
  await page.goto(pathToFileURL(htmlPath).href);
  const png = await page.screenshot();
  writeFileSync(join(outDir, 'social-preview.png'), png);
  console.log('wrote docs/assets/social-preview.png', `${(png.length / 1024).toFixed(1)} KB`);
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
