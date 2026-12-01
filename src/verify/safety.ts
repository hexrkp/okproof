// Pure, model-free safety helpers for `okproof verify`: URL scoping, input
// validation and sanitising. Plain-string parsing only: no RegExp is built from
// input and nothing here repeats an open-ended pattern over untrusted text.

import { parseHeader } from './auth.js';

/** True when `link` parses to exactly `origin`, with no userinfo. Rejects look-alike prefixes such as `http://x.test.evil.test`. */
export function isSameOriginUrl(link: string, origin: string): boolean {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return false;
  }
  return u.origin === origin && u.username === '' && u.password === '';
}

/** True when navigating to `url` (resolved against `appOrigin`) stays on the app origin. */
export function isSameOriginNavigation(appOrigin: string, url: string): boolean {
  let u: URL;
  try {
    u = new URL(url, appOrigin);
  } catch {
    return false;
  }
  return u.origin === appOrigin && u.username === '' && u.password === '';
}

/**
 * The refusal text for a goto from a repro file that would leave the app origin, or undefined when it stays.
 * One check for every replay path (plain and with actors): a repro is repository data and must not steer the browser to another host.
 */
export function gotoOriginRefusal(baseUrl: string, url: string): string | undefined {
  const appOrigin = new URL(baseUrl).origin;
  if (isSameOriginNavigation(appOrigin, url)) return undefined;
  return `goto ${JSON.stringify(url)} refused: it leaves the app origin ${appOrigin}`;
}

/** Path fragments that suggest a GET changes state. Used to skip links in read-only mode. */
const STATE_CHANGING_PATHS = ['/logout', '/signout', '/delete', '/remove', '/unsubscribe', '/cancel'];

export function isStateChangingPath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  return STATE_CHANGING_PATHS.some((s) => p.includes(s));
}

function ipv4(host: string): number[] | undefined {
  const parts = host.split('.');
  if (parts.length !== 4) return undefined;
  const nums: number[] = [];
  for (const p of parts) {
    if (p === '' || p.length > 3) return undefined;
    for (const ch of p) if (ch < '0' || ch > '9') return undefined;
    const n = Number(p);
    if (n > 255) return undefined;
    nums.push(n);
  }
  return nums;
}

function privateV4(n: number[]): boolean {
  const a = n[0]!;
  const b = n[1]!;
  return a === 0 || a === 127 || a === 10 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** True for loopback, link-local and private-range hosts (as `URL.hostname` spells them). */
export function isPrivateHost(hostname: string): boolean {
  let h = hostname.toLowerCase();
  if (h.endsWith('.')) h = h.slice(0, -1);
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  const v4 = ipv4(h);
  if (v4) return privateV4(v4);
  if (h.startsWith('[') && h.endsWith(']')) {
    const v6 = h.slice(1, -1);
    if (v6 === '::1' || v6 === '::') return true;
    const first = v6.split(':')[0]!.padStart(4, '0');
    if (first.length === 4) {
      const top = parseInt(first.slice(0, 2), 16);
      const third = parseInt(first.slice(2, 3), 16);
      if (top === 0xfe && third >= 8 && third <= 0xb) return true; // fe80::/10
      if (top === 0xfc || top === 0xfd) return true; // fc00::/7 unique local
    }
    if (v6.startsWith('::ffff:')) {
      const rest = v6.slice(7);
      const dotted = ipv4(rest);
      if (dotted) return privateV4(dotted);
      const groups = rest.split(':');
      if (groups.length === 2 && groups[0]!.length <= 4 && groups[1]!.length <= 4) {
        const hi = parseInt(groups[0]!, 16);
        const lo = parseInt(groups[1]!, 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) return privateV4([hi >> 8, hi & 255, lo >> 8, lo & 255]);
      }
    }
  }
  return false;
}

/**
 * Validates a base URL for verify/replay. It must parse and be http: or https:. A base URL that came from a
 * repro file (data anyone with commit access can edit) and not from --url may not name a loopback, link-local
 * or private host: that would let a crafted repro point the browser (and its screenshots) at internal services.
 */
export function validateBaseUrl(raw: string, opts: { fromRepro?: boolean; label?: string } = {}): URL {
  const label = opts.label ?? 'baseUrl';
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`${label} is not a valid URL: ${JSON.stringify(raw.slice(0, 200))}. Pass --url <http(s) base URL>.`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error(`${label} must use http: or https:, got ${u.protocol} (${JSON.stringify(raw.slice(0, 200))}).`);
  }
  if (opts.fromRepro && isPrivateHost(u.hostname)) {
    throw new Error(`${label} ${JSON.stringify(u.origin)} comes from the repro file and names a loopback, link-local or private host. A repro file is untrusted data, so okproof will not replay it there. Pass --url ${u.origin} explicitly if that is your app.`);
  }
  return u;
}

/** What gets stored in committed .okproof files: origin plus path. No query, fragment or userinfo. */
export function sanitizeBaseUrl(raw: string): { stored: string; stripped: string[] } {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { stored: raw, stripped: [] };
  }
  const stripped: string[] = [];
  if (u.username !== '' || u.password !== '') stripped.push('userinfo');
  if (u.search !== '') stripped.push('query string');
  if (u.hash !== '') stripped.push('fragment');
  return { stored: u.origin + u.pathname, stripped };
}

/** A warning for stderr when --url carries a query or userinfo that would otherwise land in the committed files, else undefined. */
export function baseUrlWarning(raw: string): string | undefined {
  const risky = sanitizeBaseUrl(raw).stripped.filter((s) => s !== 'fragment');
  if (risky.length === 0) return undefined;
  return `warning: --url has a ${risky.join(' and ')}. okproof stores only the origin and path in .okproof files, but the browser still uses the full URL. Prefer --header or --storage-state for credentials.`;
}

function allDigits(s: string): boolean {
  if (s === '') return false;
  for (const ch of s) if (ch < '0' || ch > '9') return false;
  return true;
}

export const MAX_STEPS_LIMIT = 200;

/** --max-steps: an integer from 1 to 200. Throws a plain message otherwise. */
export function parseMaxSteps(text: string | undefined, fallback = 15): number {
  if (text === undefined) return fallback;
  const t = text.trim();
  const n = allDigits(t) && t.length <= 6 ? Number(t) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > MAX_STEPS_LIMIT) {
    throw new Error(`--max-steps needs a whole number from 1 to ${MAX_STEPS_LIMIT}, got "${text}". The default is ${fallback}.`);
  }
  return n;
}

/** --budget-tokens: a non-negative integer (0 means no limit). Throws a plain message otherwise. */
export function parseBudgetTokens(text: string | undefined, fallback?: number): number | undefined {
  if (text === undefined) return fallback;
  const t = text.trim();
  const n = allDigits(t) && t.length <= 12 ? Number(t) : NaN;
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`--budget-tokens needs a whole number of tokens (0 means no limit), got "${text}".`);
  }
  return n;
}

/** True when the next model call should not be issued: tokens used plus what the previous call cost would pass the budget. */
export function budgetWouldBeExceeded(used: number, lastCallTokens: number, budget: number): boolean {
  return budget > 0 && used + lastCallTokens > budget;
}

export const VIEWPORT_MIN = 200;
export const VIEWPORT_MAX = 4000;

export function viewportInRange(width: unknown, height: unknown): boolean {
  return (
    typeof width === 'number' && typeof height === 'number' &&
    Number.isFinite(width) && Number.isFinite(height) &&
    width >= VIEWPORT_MIN && width <= VIEWPORT_MAX && height >= VIEWPORT_MIN && height <= VIEWPORT_MAX
  );
}

export const TIMEOUT_MIN_SECONDS = 10;
export const TIMEOUT_MAX_SECONDS = 7200;

/** --timeout: whole seconds from 10 to 7200 for the whole run; 0 or absent means no overall limit. Throws a plain message otherwise. */
export function parseTimeoutSeconds(text: string | undefined): number {
  if (text === undefined) return 0;
  const t = text.trim();
  if (t === '0') return 0;
  const n = allDigits(t) && t.length <= 6 ? Number(t) : NaN;
  if (!Number.isInteger(n) || n < TIMEOUT_MIN_SECONDS || n > TIMEOUT_MAX_SECONDS) {
    throw new Error(`--timeout needs a whole number of seconds from ${TIMEOUT_MIN_SECONDS} to ${TIMEOUT_MAX_SECONDS} for the whole run (omit it for no limit), got "${text}".`);
  }
  return n;
}

/** True when more than `seconds` have passed between `startMs` and `nowMs`. 0 or less means no limit. */
export function deadlineExceeded(startMs: number, nowMs: number, seconds: number | undefined): boolean {
  return seconds !== undefined && seconds > 0 && nowMs - startMs > seconds * 1000;
}

/** Every `Name: value` given with `flag` (for example --header or --header-b), as a record. A bad value never echoes the input. */
export function collectHeaders(list: string[], flag: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    const raw = a === flag ? list[++i] : a.startsWith(`${flag}=`) ? a.slice(flag.length + 1) : undefined;
    if (a !== flag && !a.startsWith(`${flag}=`)) continue;
    try {
      const [name, value] = parseHeader(raw ?? '');
      headers[name] = value;
    } catch (e) {
      if (flag === '--header') throw e;
      throw new Error(`${flag} must look like 'Name: value' (a plain header name, then a colon, then the value on one line).`);
    }
  }
  return headers;
}

export interface IdentitySpec {
  storageState?: string;
  headers?: Record<string, string>;
  login?: unknown;
}

const hasIdentity = (a: IdentitySpec | undefined): boolean => a !== undefined && (a.storageState !== undefined || a.login !== undefined || (a.headers !== undefined && Object.keys(a.headers).length > 0));

function sameHeaders(a: Record<string, string> | undefined, b: Record<string, string> | undefined): boolean {
  const x = Object.entries(a ?? {}).map(([k, v]) => [k.toLowerCase(), v] as const).sort();
  const y = Object.entries(b ?? {}).map(([k, v]) => [k.toLowerCase(), v] as const).sort();
  return x.length === y.length && x.every(([k, v], i) => k === y[i]![0] && v === y[i]![1]);
}

/**
 * A warning when both actors of the two-actors check would sign in as the same identity (so its cross-account
 * isolation verdict compares two sessions of one account), else undefined. Anonymous runs (no credentials at all)
 * are the normal two-visitors case and do not warn.
 */
export function sameIdentityWarning(a: IdentitySpec | undefined, b: IdentitySpec | undefined): string | undefined {
  if (!hasIdentity(a)) return undefined;
  const separate = hasIdentity(b) && !(a!.storageState === b!.storageState && sameHeaders(a!.headers, b!.headers));
  if (separate) return undefined;
  return 'warning: both actors of the two-actors check use the same identity (the same --storage-state, --header or --login), so its cross-account isolation verdict compares two sessions of ONE account and cannot show that two accounts are isolated. Give the second actor its own account with --storage-state-b <file> or --header-b "Name: value".';
}

/** Strips CR, LF and other control characters (and line or paragraph separators) and caps the length, for text that is put on one line of a prompt. */
export function oneLine(text: string, max = 200): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029) out += ' ';
    else out += ch;
    if (out.length >= max) return out.slice(0, max) + '…';
  }
  return out;
}
