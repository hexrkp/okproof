// Signed ledgers (E-6). The Action can sign what the gate saw with Sigstore, through GitHub's
// attestation action, using GitHub OIDC. This module builds the pieces and checks the result:
//
//   - the in-toto Statement (subjects: each ledger file by sha256, plus the git commit) and the
//     bare predicate. The attestation action builds and signs its own Statement from the ledger
//     files and the predicate file; the Statement written here is the same content for people
//     and tools to read, and is uploaded next to the ledgers.
//   - `okproof attestation verify`: runs `gh attestation verify` (which checks the signature and
//     the signing workflow identity) and then reads the predicate.
//
// What a valid attestation proves: this workflow, on this repository, produced these ledger
// bytes. It does NOT prove the criteria were met. Read predicate.result; a signed "not-proven"
// is a genuine attestation of a failed gate.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Ledger } from './ledger.js';
import { packageVersion } from './release-info.js';

export const LEDGER_PREDICATE_TYPE = 'https://okproof.dev/attestation/ledger/v1';
export const STATEMENT_TYPE = 'https://in-toto.io/Statement/v1';

export interface LedgerFile {
  /** File name, for example ledger-142.json. */
  name: string;
  /** The exact bytes that were written (the digest is over these). */
  bytes: string;
  ledger: Ledger;
}

export interface AttestationContext {
  /** "proven" or "not-proven": the gate's verdict for the whole run. */
  result: 'proven' | 'not-proven';
  /** owner/name */
  repository: string;
  /** 40-hex commit the ledgers describe. */
  commit: string;
  /** The workflow run URL. */
  runUrl?: string;
  version?: string;
}

export const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

export function buildPredicate(files: LedgerFile[], ctx: AttestationContext): Record<string, unknown> {
  return {
    result: ctx.result,
    repository: ctx.repository,
    commit: ctx.commit,
    ...(ctx.runUrl ? { runUrl: ctx.runUrl } : {}),
    okproofVersion: ctx.version ?? packageVersion(),
    ledgers: files.map((f) => ({
      file: f.name,
      sha256: sha256(f.bytes),
      issue: f.ledger.issue,
      proven: f.ledger.proven === true,
      criteria: f.ledger.entries.map((e) => ({ id: e.id, verdict: e.verdict, ...(e.level !== undefined ? { level: e.level } : {}), ...(e.required !== undefined ? { required: e.required } : {}) })),
    })),
  };
}

export function buildStatement(files: LedgerFile[], ctx: AttestationContext): Record<string, unknown> {
  if (!/^[0-9a-f]{40}$/.test(ctx.commit)) throw new Error('commit must be a full 40-character lowercase hex id.');
  if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(ctx.repository)) throw new Error('repository must look like owner/name.');
  if (files.length === 0) throw new Error('No ledger files to attest.');
  return {
    _type: STATEMENT_TYPE,
    subject: [
      ...files.map((f) => ({ name: f.name, digest: { sha256: sha256(f.bytes) } })),
      { name: `git+https://github.com/${ctx.repository}`, digest: { gitCommit: ctx.commit } },
    ],
    predicateType: LEDGER_PREDICATE_TYPE,
    predicate: buildPredicate(files, ctx),
  };
}

export async function readLedgerFiles(dir: string): Promise<LedgerFile[]> {
  const names = (await readdir(dir)).filter((n) => n.startsWith('ledger-') && n.endsWith('.json')).sort();
  const out: LedgerFile[] = [];
  for (const name of names) {
    const bytes = await readFile(join(dir, name), 'utf8');
    out.push({ name, bytes, ledger: JSON.parse(bytes) as Ledger });
  }
  return out;
}

/** Writes okproof-attestation.statement.json and .predicate.json into outDir; returns their paths and the ledger paths. */
export async function emitAttestation(dir: string, outDir: string, ctx: AttestationContext): Promise<{ statement: string; predicate: string; ledgers: string[] }> {
  const files = await readLedgerFiles(dir);
  const statement = buildStatement(files, ctx);
  const statementPath = join(outDir, 'okproof-attestation.statement.json');
  const predicatePath = join(outDir, 'okproof-attestation.predicate.json');
  await writeFile(statementPath, JSON.stringify(statement, null, 2) + '\n');
  await writeFile(predicatePath, JSON.stringify(statement.predicate, null, 2) + '\n');
  return { statement: statementPath, predicate: predicatePath, ledgers: files.map((f) => join(dir, f.name)) };
}

type Exec = (cmd: string, args: string[]) => { status: number; stdout: string; stderr: string };
const realExec: Exec = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
};

export interface VerifyResult {
  ok: boolean;
  lines: string[];
}

/**
 * `gh attestation verify <file> --repo R --predicate-type T --format json`, then: the predicate
 * must list this file's digest, and its result is reported. ok only when the signature verifies,
 * the digest is listed, and the result is "proven".
 */
export async function verifyLedger(file: string, repo: string, exec: Exec = realExec): Promise<VerifyResult> {
  if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repo)) return { ok: false, lines: ['--repo must look like owner/name.'] };
  const bytes = await readFile(file, 'utf8');
  const digest = sha256(bytes);
  const r = exec('gh', ['attestation', 'verify', file, '--repo', repo, '--predicate-type', LEDGER_PREDICATE_TYPE, '--format', 'json']);
  if (r.status !== 0) return { ok: false, lines: [`gh attestation verify failed for ${basename(file)}:`, (r.stderr || r.stdout).trim()] };
  let predicate: { result?: unknown; commit?: unknown; runUrl?: unknown; ledgers?: Array<{ file?: unknown; sha256?: unknown }> } | undefined;
  try {
    const parsed = JSON.parse(r.stdout) as Array<{ verificationResult?: { statement?: { predicate?: typeof predicate } } }>;
    predicate = parsed.map((p) => p.verificationResult?.statement?.predicate).find((p) => p !== undefined);
  } catch {
    return { ok: false, lines: ['gh attestation verify printed output that is not JSON.'] };
  }
  if (!predicate) return { ok: false, lines: ['The attestation has no predicate to read.'] };
  const listed = (predicate.ledgers ?? []).some((l) => l.sha256 === digest);
  const lines = [`signature verified for ${basename(file)} (sha256 ${digest})`, `predicate result: ${String(predicate.result)}`, `commit: ${String(predicate.commit)}`];
  if (typeof predicate.runUrl === 'string') lines.push(`run: ${predicate.runUrl}`);
  if (!listed) lines.push('But the predicate does not list this file digest: the attestation is for different ledger bytes.');
  lines.push('A valid signature says which workflow produced these bytes. It does not say the criteria were met: that is the result above.');
  return { ok: listed && predicate.result === 'proven', lines };
}

/** okproof attestation verify <ledger.json> --repo owner/name */
export async function runAttestationCommand(argv: string[]): Promise<number> {
  const usage = 'Usage: okproof attestation verify <ledger.json> --repo owner/name (needs the GitHub CLI, gh, logged in)';
  if (argv[0] !== 'verify') {
    console.error(usage);
    return 2;
  }
  let repo: string | undefined;
  const files: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--repo') repo = argv[++i];
    else if (argv[i]!.startsWith('--repo=')) repo = argv[i]!.slice('--repo='.length);
    else files.push(argv[i]!);
  }
  if (!repo || files.length === 0) {
    console.error(usage);
    return 2;
  }
  let ok = true;
  for (const f of files) {
    const r = await verifyLedger(f, repo);
    for (const l of r.lines) console.log(l);
    ok = ok && r.ok;
  }
  return ok ? 0 : 1;
}
