import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const repo = process.cwd();
const script = join(repo, 'scripts', 'build-site.mjs');
function build(root, out) {
    const r = spawnSync(process.execPath, [script, '--root', root, '--out', out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
}
const tmp = () => mkdtempSync(join(tmpdir(), 'okproof-site-'));
const html = (dir) => readdirSync(dir).filter((f) => f.endsWith('.html'));
const read = (dir, f) => readFileSync(join(dir, f), 'utf8');
test('site: real docs build, and every page has title, description and canonical', () => {
    const out = tmp();
    build(repo, out);
    const pages = html(out);
    for (const p of ['index.html', '404.html', 'reference.html', 'why.html', 'trust.html', 'stable-ids.html', 'changelog.html']) {
        assert.ok(pages.includes(p), `missing ${p}`);
    }
    for (const p of pages) {
        const t = read(out, p);
        assert.match(t, /<title>[^<]{5,}<\/title>/, `${p} title`);
        assert.match(t, /<meta name="description" content="[^"]{20,}"/, `${p} description`);
        assert.match(t, /<link rel="canonical" href="https:\/\/okproof\.github\.io\/okproof\/[^"]*">/, `${p} canonical`);
    }
    assert.match(read(out, 'index.html'), /"@type": "SoftwareApplication"/);
    const canonical = /<link rel="canonical" href="([^"]*)">/.exec(read(out, 'index.html'));
    assert.ok(canonical, 'index.html has a canonical link');
    const canonicalUrl = new URL(canonical[1]);
    assert.equal(canonicalUrl.protocol, 'https:');
    assert.equal(canonicalUrl.host, 'okproof.github.io');
    assert.equal(canonicalUrl.pathname, '/okproof/');
    assert.doesNotMatch(read(out, 'index.html'), /\{\{version\}\}/);
});
test('site: sitemap lists every indexable page, robots.txt points to it', () => {
    const out = tmp();
    build(repo, out);
    const sitemap = read(out, 'sitemap.xml');
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]));
    for (const u of locs) {
        assert.equal(u.protocol, 'https:');
        assert.equal(u.host, 'okproof.github.io');
    }
    const paths = new Set(locs.map((u) => u.pathname));
    for (const p of html(out).filter((f) => f !== '404.html')) {
        const expected = p === 'index.html' ? '/okproof/' : `/okproof/${p}`;
        assert.ok(paths.has(expected), `sitemap lacks ${expected}`);
    }
    assert.ok(![...paths].some((p) => p.split('/').pop() === '404.html'));
    assert.match(read(out, 'robots.txt'), /Sitemap: https:\/\/okproof\.github\.io\/okproof\/sitemap\.xml/);
});
test('site: internal links and anchors resolve', () => {
    const out = tmp();
    build(repo, out);
    const ids = new Map();
    for (const p of html(out))
        ids.set(p, new Set([...read(out, p).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
    for (const p of html(out)) {
        if (p === '404.html')
            continue; // uses absolute /okproof/ paths
        for (const m of read(out, p).matchAll(/\shref="([^"]*)"/g)) {
            const href = m[1];
            if (/^(https?|mailto):/.test(href))
                continue;
            const [file, hash] = href.split('#');
            const target = file === '' ? p : file;
            assert.ok(existsSync(join(out, target)), `${p}: broken link ${href}`);
            if (hash && target.endsWith('.html'))
                assert.ok(ids.get(target)?.has(hash), `${p}: missing anchor ${href}`);
        }
    }
});
test('site: markdown is escaped, never passed through as HTML', () => {
    const root = tmp();
    mkdirSync(join(root, 'docs'));
    mkdirSync(join(root, 'site'));
    writeFileSync(join(root, 'package.json'), '{"version":"9.9.9"}');
    writeFileSync(join(root, 'site', 'index.html'), '<!doctype html><title>x</title>');
    writeFileSync(join(root, 'README.md'), '# Readme\n\nHello.\n');
    writeFileSync(join(root, 'docs', 'evil.md'), [
        '# <script>alert(1)</script> Evil',
        '',
        'Para <img src=x onerror=alert(2)> and <b>bold</b> and `<i>code</i>`.',
        '',
        '<div onclick="alert(3)">raw html block</div>',
        '',
        '[click](javascript:alert(4)) [data](data:text/html,<script>) [ok](https://example.com/?a=1&b="2")',
        '',
        '![img](javascript:alert(5)) ![bad" onerror="alert(6)](https://example.com/a.png)',
        '',
        '| a | <u>b</u> |',
        '| --- | --- |',
        '| <script>x</script> | `<s>` |',
        '',
        '- item <iframe src=//evil></iframe>',
        '',
        '```html',
        '<script>alert(7)</script>',
        '```',
        '',
    ].join('\n'));
    const out = tmp();
    build(root, out);
    const page = read(out, 'evil.html');
    const body = page.slice(page.indexOf('<article>'), page.indexOf('</article>'));
    assert.doesNotMatch(body, /<script|<iframe|<div onclick|<b>|<u>|<s>|<i>|<img src="x"/i);
    assert.doesNotMatch(body, /href="javascript:|href="data:|src="javascript:/i);
    assert.doesNotMatch(body, /"\s+onerror=/);
    assert.match(body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(body, /&lt;div onclick=&quot;alert\(3\)&quot;&gt;/);
    assert.match(body, /href="https:\/\/example\.com\/\?a=1&amp;b=&quot;2&quot;"/);
    assert.match(page, /<title>[^<]*&lt;script&gt;[^<]*<\/title>/);
});
test('site: build is deterministic', () => {
    const a = tmp();
    const b = tmp();
    build(repo, a);
    build(repo, b);
    for (const f of readdirSync(a))
        assert.equal(read(a, f), read(b, f), f);
});
test('llms: generator is deterministic and under 300 KB; llms.txt links point at real files', async () => {
    const mod = await import(pathToFileURL(join(repo, 'scripts', 'make-llms.mjs')).href);
    const a = mod.generate(repo);
    assert.equal(a, mod.generate(repo));
    assert.ok(Buffer.byteLength(a) < 300 * 1024);
    assert.ok(a.includes('Source file: README.md') && a.includes('Source file: WHY.md') && a.includes('Source file: docs/trust.md'));
    assert.ok(!a.includes('\r'));
    assert.ok(existsSync(join(repo, 'llms-full.txt')));
    const txt = readFileSync(join(repo, 'llms.txt'), 'utf8');
    assert.match(txt, /^# okproof\n\n> /);
    for (const m of txt.matchAll(/blob\/main\/([^)#]+)\)/g)) {
        assert.ok(existsSync(join(repo, m[1])), `llms.txt links to missing ${m[1]}`);
    }
});
test('site: the inline markdown scanners are linear on hostile input', async () => {
    const mod = await import(pathToFileURL(script).href);
    const ctx = () => ({ ids: new Map(), title: undefined, link: (u) => u, image: (u) => u });
    const n = 40000;
    const hostile = {
        brackets: '['.repeat(n),
        openLinks: '[a](x '.repeat(n / 6),
        nested: '[a]('.repeat(n / 4),
        unclosedUrls: '[a](x'.repeat(n / 5) + ' '.repeat(n),
        images: '![a](b "'.repeat(n / 8),
        ticks: '`'.repeat(n),
        spans: '`a'.repeat(n / 2),
        stars: '*a '.repeat(n / 3),
        doubleStars: '**a '.repeat(n / 4),
        headingBlanks: '# a' + ' '.repeat(n) + 'x',
        headingLinks: '# ' + '['.repeat(n),
        headingHashes: '# a' + ' #'.repeat(n / 2) + 'x',
        mixed: '`*[!(]) "'.repeat(n / 9),
    };
    for (const [name, text] of Object.entries(hostile)) {
        const t0 = performance.now();
        mod.renderBlocks(text, ctx());
        const ms = performance.now() - t0;
        assert.ok(ms < 1000, `${name} took ${Math.round(ms)} ms`);
    }
});
test('site: inline markdown renders links, images, code spans, strong and emphasis as before', async () => {
    const mod = await import(pathToFileURL(script).href);
    const ctx = { ids: new Map(), title: undefined, link: (u) => u, image: (u) => (u.startsWith('x') ? null : `I/${u}`) };
    const r = (s) => mod.renderBlocks(s, ctx);
    assert.equal(r('a [t](u "ti") b ![alt](p) ![gone](x1) ``c ` d`` **s** *e* _x_'), '<p>a <a href="u">t</a> b <img src="I/p" alt="alt" loading="lazy"> gone <code>c ` d</code> <strong>s</strong> <em>e</em> _x_</p>');
    assert.equal(r('[a](b'), '<p>[a](b</p>');
    assert.equal(r('[](b) ** x ** *a*b'), '<p>[](b) ** x ** *a*b</p>');
    assert.equal(r('# [h](u) `c` ##'), '<h1 id="h-c"><a href="u">h</a> <code>c</code></h1>');
});
test('the README hero block (raw HTML for GitHub) never appears as text on the docs site', async () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const { withoutHtmlHeader } = await import(pathToFileURL(join(root, 'scripts', 'build-site.mjs')).href);
    const md = readFileSync(join(root, 'README.md'), 'utf8');
    const cleaned = withoutHtmlHeader(md);
    assert.ok(md.startsWith('<p align="center">'), 'the README starts with the hero block');
    assert.ok(!cleaned.includes('<picture>') && !cleaned.includes('<p align'), 'the whole block, including its links, is dropped');
    assert.ok(cleaned.trimStart().startsWith('# okproof'), 'the heading is what is left at the top');
});
