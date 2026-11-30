// `okproof sync --push`: the opt-in reverse of sync. Criteria that exist in the
// proof file but not in the issue are APPENDED to the issue body, so the next
// sync does not drop them. It only appends: existing text is never edited or
// removed, and the result is checked to start with the original body.
import { apiBase } from './github.js';
import { fetchIssue, issueCriteria } from './sync.js';

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const norm = (s: string): string => s.split(/\s+/).filter((t) => t !== '').join(' ');

export interface PushOptions {
  repo: string;
  issue: number;
  /** Criterion texts of the proof file, in order. */
  criteria: string[];
  /** GITHUB_TOKEN or GH_TOKEN; the token needs `issues: write`. */
  token: string | undefined;
  apiUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface PushResult {
  /** Criteria that were missing from the issue, in order. */
  added: string[];
  /** Whether a PATCH was sent. */
  patched: boolean;
  /** The issue body after the push. */
  body: string;
  title: string;
}

/**
 * The body with the missing criteria appended. A plain list is tried first; if the issue scopes criteria to an
 * "Acceptance criteria" heading and the list would fall outside it, the list goes under such a heading instead.
 * Throws if neither leaves the criteria recognised (for example the body ends inside a code block).
 */
export function appendCriteria(body: string, missing: string[]): string {
  const head = body.trimEnd();
  const items = missing.map((t) => `- [ ] ${norm(t)}`).join('\n');
  const sep = head === '' ? '' : '\n\n';
  for (const prefix of ['', '## Acceptance criteria\n']) {
    const next = `${head}${sep}${prefix}${items}\n`;
    const seen = new Set(issueCriteria(next).map(norm));
    if (missing.every((t) => seen.has(norm(t)))) return next;
  }
  throw new Error('Cannot append the criteria to this issue body safely (it may end inside a code block). Add them by hand.');
}

export async function pushMissingCriteria(opts: PushOptions): Promise<PushResult> {
  if (!REPO.test(opts.repo ?? '')) throw new Error(`Repository must look like owner/name, got "${String(opts.repo)}".`);
  if (!Number.isSafeInteger(opts.issue) || opts.issue <= 0) throw new Error(`Issue must be a positive integer, got ${String(opts.issue)}.`);
  const api = apiBase(opts.apiUrl);
  if (!api) throw new Error('GITHUB_API_URL must be an https URL.');
  if (!opts.token) throw new Error('--push needs a token with issues: write in GITHUB_TOKEN or GH_TOKEN.');
  const issue = await fetchIssue({ repo: opts.repo, issue: opts.issue, token: opts.token, apiUrl: opts.apiUrl, fetchImpl: opts.fetchImpl });
  const have = new Set(issueCriteria(issue.body).map(norm));
  const missing = opts.criteria.map(norm).filter((t, i, all) => t !== '' && !have.has(t) && all.indexOf(t) === i);
  if (missing.length === 0) return { added: [], patched: false, body: issue.body, title: issue.title };
  const body = appendCriteria(issue.body, missing);
  const res = await (opts.fetchImpl ?? fetch)(`${api}/repos/${opts.repo}/issues/${opts.issue}`, {
    method: 'PATCH',
    headers: {
      authorization: `Bearer ${opts.token}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'x-github-api-version': '2022-11-28',
    },
    body: JSON.stringify({ body }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 403 || res.status === 401) throw new Error(`GitHub refused the update (${res.status}) to ${opts.repo}#${opts.issue}: the token needs issues: write.`);
  if (!res.ok) throw new Error(`Updating ${opts.repo}#${opts.issue} failed (${res.status}).`);
  return { added: missing, patched: true, body, title: issue.title };
}
