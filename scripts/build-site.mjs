// Builds the static docs site (GitHub Pages) with no dependencies.
//
//   node scripts/build-site.mjs [--root <dir>] [--out <dir>]
//
// Reads README.md, WHY.md, CHANGELOG.md and docs/*.md from --root (default: the
// current directory), copies the hand-written files in <root>/site, converts the
// markdown to HTML pages and writes sitemap.xml. Output goes to --out
// (default <root>/_site). The markdown converter handles only the subset the
// docs use and never passes raw HTML through: every character of the source is
// escaped.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const BASE_URL = 'https://rudr19.github.io/okproof/';
export const REPO_URL = 'https://github.com/rudr19/okproof';
const RAW_URL = 'https://raw.githubusercontent.com/rudr19/okproof/main/';

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 _-]/g, '')
    .trim()
    .replace(/ /g, '-');
}

// ---------------------------------------------------------------- inline

const SAFE_SCHEME = /^(https?|mailto):/i;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function inline(raw, ctx) {
  const stash = [];
  const hold = (html) => {
    stash.push(html);
    return `\u0000${stash.length - 1}\u0000`;
  };
  let s = raw.replace(/\u0000/g, '');
  // code spans first, so their content is never interpreted
  s = s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, _t, code) => hold(`<code>${esc(code.trim())}</code>`));
  s = esc(s);
  // images
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*?&quot;)?\)/g, (_, alt, url) => {
    const src = ctx.image(url);
    return src ? hold(`<img src="${src}" alt="${alt}" loading="lazy">`) : alt;
  });
  // links (text may hold stashed images / code)
  s = s.replace(/\[((?:[^\[\]]|\u0000\d+\u0000)+)\]\(([^)\s]+)(?:\s+&quot;[^)]*?&quot;)?\)/g, (_, text, url) => {
    const href = ctx.link(url);
    if (!href) return text;
    const rel = /^https?:/i.test(href) ? ' rel="noopener"' : '';
    return hold(`<a href="${href}"${rel}>${text}</a>`);
  });
  s = s.replace(/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g, '$1<em>$2</em>');
  for (let i = 0; i < 5 && s.includes('\u0000'); i++) {
    s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => stash[Number(n)] ?? '');
  }
  return s.replace(/\u0000/g, '');
}

// ---------------------------------------------------------------- blocks

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([A-Za-z0-9_+-]*)[^`]*$/;
const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const UL = /^(\s{0,3})([-*+])\s+(.*)$/;
const OL = /^(\s{0,3})(\d{1,9})[.)]\s+(.*)$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function splitRow(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\\' && t[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (c === '`') {
      inCode = !inCode;
      cur += c;
    } else if (c === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim() !== '' || cells.length === 0) cells.push(cur.trim());
  return cells;
}

const startsBlock = (line) =>
  FENCE.test(line) || HEADING.test(line) || UL.test(line) || OL.test(line) || HR.test(line) || /^\s{0,3}>/.test(line);

export function renderBlocks(src, ctx) {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i++;
      continue;
    }
    let m = FENCE.exec(line);
    if (m) {
      const [, fence, lang] = m;
      const body = [];
      i++;
      while (i < lines.length && !(lines[i].trim().startsWith(fence[0].repeat(fence.length)) && lines[i].trim().replace(/[`~]/g, '') === '')) {
        body.push(lines[i]);
        i++;
      }
      i++;
      const cls = lang ? ` class="language-${esc(lang)}"` : '';
      out.push(`<pre><code${cls}>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    m = HEADING.exec(line);
    if (m) {
      const level = m[1].length;
      const text = m[2];
      const plain = text.replace(/`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_]/g, '');
      let id = slugify(plain) || 'section';
      const n = ctx.ids.get(id) ?? 0;
      ctx.ids.set(id, n + 1);
      if (n > 0) id = `${id}-${n}`;
      if (level === 1 && ctx.title === undefined) ctx.title = plain;
      out.push(`<h${level} id="${esc(id)}">${inline(text, ctx)}</h${level}>`);
      i++;
      continue;
    }
    if (HR.test(line) && !UL.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        body.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${renderBlocks(body.join('\n'), ctx)}</blockquote>`);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      const th = head.map((c) => `<th>${inline(c, ctx)}</th>`).join('');
      const tr = rows
        .map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] ?? '', ctx)}</td>`).join('')}</tr>`)
        .join('');
      out.push(`<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`);
      continue;
    }
    const lm = UL.exec(line) || OL.exec(line);
    if (lm) {
      const ordered = OL.test(line) && !UL.test(line);
      const marker = ordered ? OL : UL;
      const items = [];
      while (i < lines.length) {
        const mm = marker.exec(lines[i]);
        if (!mm) break;
        const body = [mm[3]];
        i++;
        while (i < lines.length) {
          const l = lines[i];
          if (l.trim() === '') {
            // a blank line continues the item only if indented text follows
            let j = i;
            while (j < lines.length && lines[j].trim() === '') j++;
            if (j < lines.length && /^\s{2,}\S/.test(lines[j])) {
              body.push('');
              i = j;
              continue;
            }
            break;
          }
          if (/^\s{2,}\S/.test(l)) {
            body.push(l.replace(/^ {1,4}/, ''));
            i++;
            continue;
          }
          if (startsBlock(l) || l.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) break;
          body.push(l); // lazy continuation
          i++;
        }
        const inner = renderBlocks(body.join('\n'), ctx).replace(/^<p>([\s\S]*?)<\/p>$/, '$1');
        items.push(`<li>${inner}</li>`);
        while (i < lines.length && lines[i].trim() === '' && i + 1 < lines.length && marker.test(lines[i + 1])) i++;
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]))) {
      para.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${inline(para.join(' '), ctx)}</p>`);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- pages

const TITLES = {
  'README.md': 'okproof reference: CLI, GitHub Action, evidence levels, MCP server',
  'WHY.md': 'Why okproof: an auditor that tries to disprove "done"',
  'CHANGELOG.md': 'okproof changelog',
  'docs/trust.md': 'okproof trust model: what is and is not checked',
  'docs/stable-ids.md': 'Stable criterion ids in okproof proof files',
};
const DESCRIPTIONS = {
  'README.md':
    'Full okproof reference: proof files, ledger, merge gate, GitHub Action, evidence levels E0 to E4, differential proof, revert check, verifier, MCP server and CLI.',
  'WHY.md':
    'The idea behind okproof: judge each acceptance criterion with evidence, count silence against the claim, and never let the author grade the work.',
  'CHANGELOG.md': 'Release notes for okproof, newest first.',
  'docs/trust.md':
    'What okproof can and cannot guarantee, and why CODEOWNERS plus required review is the real control for proof files and ledgers.',
  'docs/stable-ids.md':
    'How to give an okproof acceptance criterion a stable id with {#id} so tests keep claiming the right criterion when lines move.',
};
const NAV = [
  ['index.html', 'Home'],
  ['reference.html', 'Reference'],
  ['why.html', 'Why'],
  ['trust.html', 'Trust model'],
  ['stable-ids.html', 'Stable ids'],
  ['changelog.html', 'Changelog'],
];

function plainSummary(md) {
  for (const block of md.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const b = block.trim();
    if (!b || /^(#|```|~~~|\||>|[-*+]\s|\d+[.)]\s|\[!\[)/.test(b)) continue;
    const t = b
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*_]/g, '')
      .replace(/\s+/g, ' ');
    return t.length > 200 ? `${t.slice(0, 197).trimEnd()}...` : t;
  }
  return 'okproof documentation.';
}

export function discoverSources(root) {
  const list = [];
  for (const f of ['README.md', 'WHY.md']) if (existsSync(join(root, f))) list.push(f);
  const docs = join(root, 'docs');
  if (existsSync(docs)) {
    for (const f of readdirSync(docs).filter((n) => n.endsWith('.md')).sort()) list.push(`docs/${f}`);
  }
  if (existsSync(join(root, 'CHANGELOG.md'))) list.push('CHANGELOG.md');
  return list.map((src) => {
    const base = basename(src, '.md').toLowerCase();
    const out = src === 'README.md' ? 'reference.html' : `${base.replace(/[^a-z0-9-]/g, '-')}.html`;
    return { src, out };
  });
}

function layout({ title, description, canonical, body, active }) {
  const nav = NAV.map(([href, label]) => `<a href="${href}"${href === active ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="okproof">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="site-header"><div class="wrap"><a class="brand" href="index.html">okproof</a><nav aria-label="Main">${nav}<a href="${REPO_URL}" rel="noopener">GitHub</a></nav></div></header>
<main class="wrap doc">
${body}
</main>
<footer class="site-footer"><div class="wrap">okproof is open source under Apache-2.0. <a href="${REPO_URL}" rel="noopener">Source</a> · <a href="https://www.npmjs.com/package/okproof" rel="noopener">npm</a></div></footer>
</body>
</html>
`;
}

export function buildSite({ root = process.cwd(), out = join(root, '_site') } = {}) {
  root = resolve(root);
  out = resolve(out);
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const sources = discoverSources(root);
  const outBySrc = new Map(sources.map((s) => [s.src, s.out]));

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // hand-written files: copy, filling in {{version}}
  const siteDir = join(root, 'site');
  if (existsSync(siteDir)) {
    for (const f of readdirSync(siteDir)) {
      const from = join(siteDir, f);
      if (/\.(html|xml|txt|css|svg)$/.test(f)) {
        const text = readFileSync(from, 'utf8').replace(/\{\{version\}\}/g, pkg.version);
        writeFileSync(join(out, f), text);
      } else copyFileSync(from, join(out, f));
    }
  }

  const pages = [];
  if (existsSync(join(out, 'index.html'))) pages.push('index.html');

  for (const { src, out: outName } of sources) {
    const srcDir = posix.dirname(src);
    const ctx = {
      ids: new Map(),
      title: undefined,
      link(url) {
        if (ANY_SCHEME.test(url)) return SAFE_SCHEME.test(url) ? url : null;
        if (url.startsWith('//')) return null;
        if (url.startsWith('#')) return url;
        const [pathPart, hash = ''] = url.split('#');
        const target = posix.normalize(posix.join(srcDir, pathPart.replace(/&amp;/g, '&')));
        if (target.startsWith('..')) return null;
        const mapped = outBySrc.get(target);
        if (mapped) return hash ? `${mapped}#${hash}` : mapped;
        return `${REPO_URL}/blob/main/${target}${hash ? `#${hash}` : ''}`;
      },
      image(url) {
        if (ANY_SCHEME.test(url)) return /^https:/i.test(url) ? url : null;
        const target = posix.normalize(posix.join(srcDir, url.replace(/&amp;/g, '&')));
        if (target.startsWith('..')) return null;
        return `${RAW_URL}${target}`;
      },
    };
    let md = readFileSync(join(root, src), 'utf8');
    // badge rows are noise on a docs page
    md = md.split(/\r?\n/).filter((l) => !/^\s*\[!\[.*\]\(.*\)\]\(.*\)\s*$/.test(l)).join('\n');
    const html = renderBlocks(md, ctx);
    const title = TITLES[src] ?? `${ctx.title ?? basename(src, '.md')} | okproof`;
    const description = DESCRIPTIONS[src] ?? plainSummary(md);
    const page = layout({
      title,
      description,
      canonical: BASE_URL + outName,
      body: `<article>\n${html}\n</article>\n<p class="edit"><a href="${REPO_URL}/blob/main/${src}" rel="noopener">View source on GitHub</a></p>`,
      active: outName,
    });
    writeFileSync(join(out, outName), page);
    pages.push(outName);
  }

  const urls = pages.map((p) => (p === 'index.html' ? BASE_URL : BASE_URL + p));
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${esc(u)}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  writeFileSync(join(out, 'sitemap.xml'), sitemap);
  if (!existsSync(join(out, 'robots.txt'))) {
    writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BASE_URL}sitemap.xml\n`);
  }
  return { out, pages };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const k = args.indexOf(name);
    return k >= 0 ? args[k + 1] : undefined;
  };
  const root = opt('--root') ?? process.cwd();
  const { out, pages } = buildSite({ root, out: opt('--out') ?? join(resolve(root), '_site') });
  console.log(`Built ${pages.length} pages into ${out}`);
}
