// Used by action.yml when the attest input is true. Decides whether signing is possible and,
// if so, writes the Statement and predicate next to the ledgers.
//
// Signing needs GitHub OIDC (the job has `id-token: write`, and the workflow `attestations:
// write`). A pull request from a fork never gets either, so this skips with a notice and the
// gate is unaffected. Outputs: go (true/false), predicate (path), subjects (newline-separated
// ledger paths).
import { appendFileSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

/** Why signing must be skipped, or undefined when it can go ahead. */
export function skipReason(env, event) {
  if (env.ATTEST !== 'true') return 'attest is not true';
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL) return 'the job has no OIDC token (add `permissions: id-token: write` and `attestations: write` to the job)';
  const head = event?.pull_request?.head?.repo?.full_name;
  if (head && head !== env.GITHUB_REPOSITORY) return 'this is a pull request from a fork, which GitHub gives no OIDC token';
  return undefined;
}

export async function main(env = process.env) {
  let event;
  try {
    event = env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : undefined;
  } catch {
    event = undefined;
  }
  const out = {};
  const reason = skipReason(env, event);
  if (reason) {
    if (env.ATTEST === 'true') console.log(`::notice title=okproof attestation skipped::${reason}. The gate result is unchanged.`);
    out.go = 'false';
  } else {
    const { emitAttestation } = await import('../dist/src/attestation.js');
    const dir = env.DIR || '.okproof';
    // The head commit of a pull request is not GITHUB_SHA (that is the merge commit); the ledgers describe the tested merge result.
    const r = await emitAttestation(dir, dir, {
      result: env.PROVEN === 'true' ? 'proven' : 'not-proven',
      repository: env.GITHUB_REPOSITORY,
      commit: env.GITHUB_SHA,
      runUrl: env.GITHUB_SERVER_URL && env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : undefined,
    });
    out.go = 'true';
    out.predicate = r.predicate;
    out.subjects = r.ledgers.join('\n');
  }
  const text = Object.entries(out)
    .map(([k, v]) => {
      if (!String(v).includes('\n')) return `${k}=${v}\n`;
      const delim = `OKPROOF_${randomUUID()}`;
      return `${k}<<${delim}\n${v}\n${delim}\n`;
    })
    .join('');
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, text);
  else process.stdout.write(text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`::error::okproof attestation: ${e.message}`);
    process.exit(1);
  });
}
