// Playwright Test reporter. In playwright.config.ts:
//
//   reporter: [['list'], ['okproof/playwright', { dir: '.okproof' }]]
//
// Typed structurally so okproof needs no dependency on @playwright/test.
import { isAbsolute, relative, basename } from 'node:path';
import { finalize } from './finalize.js';
/**
 * Count Playwright `expect` steps (soft assertions included) in a result's step
 * tree. Undefined when the result carries no step list, so the count is unknown.
 */
export function countAssertions(steps) {
    if (!Array.isArray(steps))
        return undefined;
    let count = 0;
    const stack = [...steps];
    while (stack.length > 0) {
        const step = stack.pop();
        if (!step || typeof step !== 'object')
            continue;
        if (step.category === 'expect')
            count++;
        if (Array.isArray(step.steps))
            stack.push(...step.steps);
    }
    return count;
}
const STATUS = {
    passed: 'passed',
    failed: 'failed',
    timedOut: 'timed-out',
    skipped: 'skipped',
    interrupted: 'interrupted',
};
/**
 * The describe titles between the file and the test. Playwright's titlePath() is [root, project, file, ...describes, test],
 * so the project and file entries must never be read for tags (a file called "[okproof:7.card].spec.ts" would otherwise
 * claim the criterion for every test in it). The file entry is found by the test's own file path; without it, none are read.
 */
export function describeTitles(titlePath, file) {
    if (file === undefined)
        return [];
    const slash = (p) => p.split('\\').join('/');
    const f = slash(file);
    const at = titlePath.findIndex((s, i) => i < titlePath.length - 1 && s !== '' && (f === slash(s) || f.endsWith('/' + slash(s))));
    return at < 0 ? [] : titlePath.slice(at + 1, -1);
}
/**
 * The title okproof reads tags from: the test's own title, plus any [okproof:...] tag on an enclosing describe
 * (a tag on a describe covers the tests inside it).
 */
export function titleWithSuiteTags(title, titlePath, file) {
    const extra = [];
    for (const segment of describeTitles(titlePath, file)) {
        let from = 0;
        for (;;) {
            const open = segment.indexOf('[okproof:', from);
            if (open < 0)
                break;
            const close = segment.indexOf(']', open);
            if (close < 0)
                break;
            const tag = segment.slice(open, close + 1);
            if (!title.includes(tag) && !extra.includes(tag))
                extra.push(tag);
            from = close + 1;
        }
    }
    return extra.length === 0 ? title : `${title} ${extra.join(' ')}`;
}
/** A trace path without the runner's absolute directory: relative to the working directory when inside it, else the file name. */
export function shortEvidencePath(path, cwd = process.cwd()) {
    if (!isAbsolute(path))
        return path;
    const rel = relative(cwd, path);
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) ? rel.split('\\').join('/') : basename(path);
}
export default class OkproofPlaywrightReporter {
    options;
    /** Latest result per test; a pass after a retry is recorded as flaky. */
    results = new Map();
    /** True for a --shard run: this process saw only some of the tests. */
    sharded = false;
    constructor(options = {}) {
        this.options = options;
    }
    onBegin(config) {
        this.sharded = config?.shard !== undefined && config.shard !== null;
    }
    onTestEnd(test, result) {
        const key = test.id ?? test.titlePath().join(' > ');
        let status = STATUS[result.status];
        if (status === 'passed' && result.retry > 0)
            status = 'flaky';
        const trace = result.attachments.find((a) => a.name === 'trace' && a.path)?.path;
        const evidence = trace ? shortEvidencePath(trace) : `${status} in ${(result.duration / 1000).toFixed(1)}s`;
        const assertions = countAssertions(result.steps);
        this.results.set(key, { title: titleWithSuiteTags(test.title, test.titlePath(), test.location?.file), ...(test.location?.file ? { file: test.location.file } : {}), status, evidence, ...(assertions !== undefined ? { assertions } : {}) });
    }
    async onEnd() {
        // A shard sees only some of the tests, so its ledger would mark the others untested and its PR comment
        // would fight the other shards'. Write nothing to GitHub from a shard; gate on the merged results instead.
        const options = this.sharded ? { ...this.options, github: false } : this.options;
        const { lines } = await finalize([...this.results.values()], options);
        for (const line of lines)
            console.log(line);
        if (this.sharded)
            console.log('okproof: sharded run, so no PR comment was written. Merge the shards\' results and run okproof gate --results on them.');
    }
    printsToStdio() {
        return false;
    }
}
