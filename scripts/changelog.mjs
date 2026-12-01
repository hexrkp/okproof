// Changelog fragments, so two pull requests never edit the same lines of CHANGELOG.md.
//
// A change adds one small file to changelog.d/, named <topic>.<category>.md, for example
// changelog.d/matrix-problems.fixed.md. The category is added, changed, deprecated, removed, fixed or security.
// The file holds the entry: one or more lines starting with "- ", or plain text that becomes one bullet.
//
//   node scripts/changelog.mjs --check      every fragment is named and filled in properly (exit 1 if not)
//   node scripts/changelog.mjs --check --require-added <base-sha>
//                                           also fail unless this change added a fragment (git diff <base-sha> HEAD)
//   node scripts/changelog.mjs --release    move the fragments into CHANGELOG.md under "Unreleased", then delete them
//
// Both take --root <dir> (default: the current directory). No dependencies; every loop is linear in its input.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CATEGORIES = ['added', 'changed', 'deprecated', 'removed', 'fixed', 'security'];
// `none` says "no user-visible change" (CI, tests, internal refactor). It satisfies --require-added but is not copied
// into CHANGELOG.md; it is deleted at release like any other fragment.
const ALLOWED = [...CATEGORIES, 'none'];
const title = (c) => c.charAt(0).toUpperCase() + c.slice(1);

/** The fragments in `dir`, sorted by file name, with a problem list for any that are malformed. */
export function readFragments(dir) {
  const fragments = [];
  const problems = [];
  if (!existsSync(dir)) return { fragments, problems };
  for (const name of readdirSync(dir).sort()) {
    if (name === 'README.md' || name.startsWith('.')) continue;
    if (!name.endsWith('.md')) {
      problems.push(`${name}: not a .md file`);
      continue;
    }
    const stem = name.slice(0, -3);
    const dot = stem.lastIndexOf('.');
    const topic = dot > 0 ? stem.slice(0, dot) : '';
    const category = dot > 0 ? stem.slice(dot + 1) : '';
    if (!topic || !ALLOWED.includes(category)) {
      problems.push(`${name}: name it <topic>.<category>.md with a category of ${ALLOWED.join(', ')}`);
      continue;
    }
    const text = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n').trim();
    if (text === '') {
      problems.push(`${name}: empty`);
      continue;
    }
    const lines = text.split('\n');
    const bullets = lines[0].startsWith('- ') ? lines : [`- ${lines.join(' ')}`];
    fragments.push({ name, category, bullets });
  }
  return { fragments, problems };
}

/** CHANGELOG text with the fragments merged under "## [Unreleased]". */
export function mergeFragments(changelog, fragments) {
  const lines = changelog.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.trim() === '## [Unreleased]');
  if (start < 0) throw new Error('CHANGELOG.md has no "## [Unreleased]" heading');
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  // the Unreleased section as [heading | undefined, body lines] groups
  const head = lines.slice(0, start + 1);
  const tail = lines.slice(end);
  const sections = [];
  let current = { heading: undefined, body: [] };
  for (const l of lines.slice(start + 1, end)) {
    if (l.startsWith('### ')) {
      sections.push(current);
      current = { heading: l.slice(4).trim().toLowerCase(), headingText: l, body: [] };
    } else current.body.push(l);
  }
  sections.push(current);
  const trimBody = (b) => {
    while (b.length > 0 && b[b.length - 1].trim() === '') b.pop();
    while (b.length > 0 && b[0].trim() === '') b.shift();
    return b;
  };
  for (const s of sections) trimBody(s.body);
  for (const category of CATEGORIES) {
    const mine = fragments.filter((f) => f.category === category).flatMap((f) => f.bullets);
    if (mine.length === 0) continue;
    let section = sections.find((s) => s.heading === category);
    if (!section) {
      section = { heading: category, headingText: `### ${title(category)}`, body: [] };
      sections.push(section);
    }
    section.body.push(...mine);
  }
  const out = [...head, ''];
  for (const s of sections) {
    if (s.heading === undefined) {
      if (s.body.length > 0) out.push(...s.body, '');
      continue;
    }
    out.push(s.headingText, '', ...s.body, '');
  }
  return [...out, ...tail].join('\n').replace(/\n{3,}/g, '\n\n');
}

function main() {
  const args = process.argv.slice(2);
  const rootAt = args.indexOf('--root');
  const root = rootAt >= 0 && args[rootAt + 1] ? args[rootAt + 1] : '.';
  const dir = join(root, 'changelog.d');
  const { fragments, problems } = readFragments(dir);
  if (args.includes('--check')) {
    for (const p of problems) console.error(`changelog.d/${p}`);
    console.log(`${fragments.length} changelog fragment(s), ${problems.length} problem(s).`);
    const reqAt = args.indexOf('--require-added');
    if (reqAt >= 0) {
      const base = args[reqAt + 1];
      if (!base || base.startsWith('-')) {
        console.error('--require-added needs a base commit sha');
        process.exit(2);
      }
      const diff = spawnSync('git', ['-C', root, 'diff', '--name-only', '--diff-filter=A', base, 'HEAD', '--', 'changelog.d'], { encoding: 'utf8' });
      if (diff.status !== 0) {
        console.error(`could not list the files this change added (git diff ${base} HEAD failed): ${(diff.stderr || '').trim()}`);
        process.exit(2);
      }
      const added = diff.stdout.split('\n').filter((l) => l.endsWith('.md') && !l.endsWith('README.md'));
      if (added.length === 0) {
        console.error('This change adds no changelog fragment. Add changelog.d/<topic>.<category>.md (see changelog.d/README.md); use the category "none" when nothing user-visible changed.');
        process.exit(1);
      }
    }
    process.exit(problems.length > 0 ? 1 : 0);
  }
  if (args.includes('--release')) {
    if (problems.length > 0) {
      for (const p of problems) console.error(`changelog.d/${p}`);
      process.exit(1);
    }
    if (fragments.length === 0) {
      console.log('No changelog fragments to release.');
      return;
    }
    const file = join(root, 'CHANGELOG.md');
    writeFileSync(file, mergeFragments(readFileSync(file, 'utf8'), fragments.filter((f) => f.category !== 'none')));
    for (const f of fragments) rmSync(join(dir, f.name));
    console.log(`Moved ${fragments.length} fragment(s) into CHANGELOG.md under Unreleased.`);
    return;
  }
  console.error('Usage: node scripts/changelog.mjs --check [--require-added <base-sha>] | --release [--root <dir>]');
  process.exit(2);
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) main();
