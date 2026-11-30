// Writes the okproof logo files from one set of shapes, so the mark, the two lockups and the
// favicon can never drift apart:  node scripts/make-logo.mjs
//
// The mark is the product's own syntax: a check inside square brackets, like the [okproof:142.1] tag a test
// carries. The check breaks out through the right bracket (with a knocked-out gap), because the proof goes
// past the claim. The wordmark is monoline rounded strokes (no font, so it looks the same everywhere).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const INK = '#0b1220'; // the tile
const INK_2 = '#16233f';
const BRACKET = '#cfd8e6';
const CHECK = '#34d399';
const CHECK_HI = '#7ef0c0';

/** The mark on a 128 x 128 tile. `id` keeps gradient ids unique when two marks share a page. */
function mark(id, { frame = false, heavy = false } = {}) {
  const bw = heavy ? 14 : 10; // bracket stroke
  const cw = heavy ? 15 : 11; // check stroke
  const gap = cw + 11; // the knock-out around the check
  return `<defs>
    <linearGradient id="${id}-t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${INK}"/><stop offset="1" stop-color="${INK_2}"/></linearGradient>
    <linearGradient id="${id}-c" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${CHECK}"/><stop offset="1" stop-color="${CHECK_HI}"/></linearGradient>
  </defs>
  <rect width="128" height="128" rx="30" fill="url(#${id}-t)"${frame ? ' stroke="#2b3a5c" stroke-width="2"' : ''}/>
  <path d="M46 30 H27 V98 H46" fill="none" stroke="${BRACKET}" stroke-width="${bw}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M82 30 H101 V98 H82" fill="none" stroke="${BRACKET}" stroke-width="${bw}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M45 68 L60 83 L110 26" fill="none" stroke="${INK}" stroke-width="${gap}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M45 68 L60 83 L110 26" fill="none" stroke="url(#${id}-c)" stroke-width="${cw}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/**
 * "okproof" as monoline strokes. Baseline y = 88, x-height top y = 50, ascender top y = 28, descender y = 108.
 * Every letter is a 36-wide cell on a 50 pitch, drawn with round caps to echo the check mark.
 */
function wordmark(x0, okColor, proofColor, w = 9.5) {
  const cell = 50;
  const at = (i) => x0 + i * cell;
  const o = (cx) => `<circle cx="${cx}" cy="69" r="16.5"/>`;
  const parts = [];
  // o
  parts.push({ c: okColor, d: o(at(0) + 18) });
  // k
  {
    const s = at(1) + 4;
    parts.push({ c: okColor, d: `<path d="M${s} 28 V88 M${s + 30} 50 L${s + 2} 72 M${s + 11} 65 L${s + 31} 88"/>` });
  }
  // p
  {
    const s = at(2) + 4;
    parts.push({ c: proofColor, d: `<path d="M${s} 50 V108"/><circle cx="${s + 16.5}" cy="69" r="16.5"/>` });
  }
  // r
  {
    const s = at(3) + 6;
    parts.push({ c: proofColor, d: `<path d="M${s} 50 V88 M${s} 70 C${s} 56 ${s + 9} 52 ${s + 24} 52"/>` });
  }
  // o
  parts.push({ c: proofColor, d: o(at(4) + 18 - 2) });
  // o
  parts.push({ c: proofColor, d: o(at(5) + 18 - 2) });
  // f
  {
    const s = at(6) - 2;
    parts.push({ c: proofColor, d: `<path d="M${s + 22} 31 C${s + 8} 27 ${s} 35 ${s} 48 V88 M${s - 11} 52 H${s + 22}"/>` });
  }
  return parts.map((p) => `<g fill="none" stroke="${p.c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${p.d}</g>`).join('\n  ');
}

const W = 128 + 28 + 7 * 50 + 6;

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-labelledby="t">
  <title id="t">okproof</title>
  ${mark('f', { heavy: true })}
</svg>
`;

const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-labelledby="t">
  <title id="t">okproof</title>
  ${mark('m')}
</svg>
`;

const lockup = (id, ok, proof, frame) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 128" width="${W}" height="128" role="img" aria-labelledby="t">
  <title id="t">okproof</title>
  ${mark(id, { frame })}
  ${wordmark(158, ok, proof)}
</svg>
`;

const out = {
  'docs/assets/logo-mark.svg': markSvg,
  'site/favicon.svg': faviconSvg,
  'docs/assets/logo-light.svg': lockup('l', '#059669', '#0f172a', false),
  'docs/assets/logo-dark.svg': lockup('d', '#34d399', '#f1f5f9', true),
};

for (const [rel, text] of Object.entries(out)) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  console.log(`wrote ${rel}`);
}
