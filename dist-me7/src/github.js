// Publishes ledgers on GitHub: always to the job summary, and as one pull
// request comment that is updated in place on reruns.
import { appendFile, readFile } from 'node:fs/promises';
import { COMMENT_MARKER, REPO_PATTERN, renderReport, runUrl, truncateAtRow } from './comment.js';
export { COMMENT_MARKER };
/**
 * The headline comes from the gate result when given (the proof files are the
 * source of truth, so a stale ledger is never "proven"). Without one it is
 * recomputed from the entries, never read from `ledger.proven`.
 */
export function renderComment(ledgers, gate, options = {}) {
    return renderReport([{ ledgers }], gate, options);
}
/** The pull request number from the event payload, or from refs/pull/N/merge. */
export async function pullRequestNumber(env) {
    if (env.GITHUB_EVENT_PATH) {
        try {
            const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
            const n = event?.pull_request?.number ?? event?.issue?.number;
            if (typeof n === 'number')
                return n;
        }
        catch {
            // Fall through to the ref.
        }
    }
    const m = /^refs\/pull\/(\d+)\//.exec(env.GITHUB_REF ?? '');
    return m ? Number(m[1]) : undefined;
}
/** GitHub rejects comments over 65,536 characters; stay under it. */
export const MAX_COMMENT_CHARS = 60_000;
export function capBody(body) {
    return truncateAtRow(body, MAX_COMMENT_CHARS, 'the job summary or the check run');
}
/** The API origin: https only, no credentials, query or fragment. */
export function apiBase(raw) {
    try {
        const url = new URL(raw || 'https://api.github.com');
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
            return undefined;
        return url.toString().replace(/\/$/, '');
    }
    catch {
        return undefined;
    }
}
/**
 * Who the token posts as. A personal token answers GET /user. The workflow's GITHUB_TOKEN (and app tokens)
 * cannot, and comments made with it are authored by github-actions[bot].
 */
async function ownLogin(base, headers, env, fetchImpl) {
    try {
        const res = await fetchImpl(`${base}/user`, { headers });
        if (res.ok) {
            const body = (await res.json());
            if (typeof body?.login === 'string' && body.login !== '')
                return body.login;
        }
    }
    catch {
        /* fall through to the default */
    }
    return env.OKPROOF_COMMENT_AUTHOR || 'github-actions[bot]';
}
/** Up to this many pages of 100 comments are searched for our marker. */
const MAX_PAGES = 10;
export async function publishToGitHub(ledgers, env = process.env, fetchImpl = fetch, gate, opts = {}) {
    if (env.GITHUB_ACTIONS !== 'true') {
        return { summary: false, comment: 'skipped', reason: 'not running in GitHub Actions' };
    }
    const body = capBody(opts.body ?? renderComment(ledgers, gate, { runUrl: runUrl(env) }));
    let summary = false;
    if (env.GITHUB_STEP_SUMMARY) {
        try {
            await appendFile(env.GITHUB_STEP_SUMMARY, body.replace(COMMENT_MARKER + '\n', '') + '\n');
            summary = true;
        }
        catch (e) {
            return { summary, comment: 'skipped', reason: `writing the job summary failed (${e.message})` };
        }
    }
    if (opts.comment === false)
        return { summary, comment: 'skipped', reason: 'comment is off' };
    const token = env.GITHUB_TOKEN || env.GH_TOKEN;
    if (!token)
        return { summary, comment: 'skipped', reason: 'no GITHUB_TOKEN' };
    // Everything that shapes the request URL is validated, so values read from
    // the environment or the event file can't redirect it.
    const repo = env.GITHUB_REPOSITORY ?? '';
    if (!REPO_PATTERN.test(repo))
        return { summary, comment: 'skipped', reason: 'invalid or missing GITHUB_REPOSITORY' };
    const pr = await pullRequestNumber(env);
    if (!pr)
        return { summary, comment: 'skipped', reason: 'not a pull request' };
    const api = apiBase(env.GITHUB_API_URL);
    if (!api)
        return { summary, comment: 'skipped', reason: 'GITHUB_API_URL must be an https URL' };
    const base = `${api}/repos/${repo}/issues`;
    const apiRoot = api;
    const headers = {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'x-github-api-version': '2022-11-28',
    };
    // A network failure must not fail the run: the ledger is already written.
    try {
        // Only a marked comment written by this token's own identity is ours. Anyone can post the marker text,
        // and a PATCH on someone else's comment fails, which would silence okproof for the whole pull request.
        const me = (await ownLogin(apiRoot, headers, env, fetchImpl)).toLowerCase();
        let mine;
        for (let page = 1; page <= MAX_PAGES && !mine; page++) {
            const list = await fetchImpl(`${base}/${pr}/comments?per_page=100&page=${page}`, { headers });
            if (!list.ok)
                return { summary, comment: 'skipped', reason: `listing comments failed (${list.status})` };
            const comments = (await list.json());
            mine = comments.find((c) => Number.isSafeInteger(c.id) && c.id > 0 && c.body?.startsWith(COMMENT_MARKER) && c.user?.login?.toLowerCase() === me);
            if (comments.length < 100)
                break;
        }
        const res = mine
            ? await fetchImpl(`${base}/comments/${mine.id}`, { method: 'PATCH', headers, body: JSON.stringify({ body }) })
            : await fetchImpl(`${base}/${pr}/comments`, { method: 'POST', headers, body: JSON.stringify({ body }) });
        if (!res.ok) {
            // A fork's pull_request token is read-only: say so instead of failing the run.
            return { summary, comment: 'skipped', reason: `posting the comment failed (${res.status})` };
        }
        return { summary, comment: mine ? 'updated' : 'created' };
    }
    catch (e) {
        return { summary, comment: 'skipped', reason: `GitHub request failed (${e.message})` };
    }
}
