// The probe-aware half of `okproof verify`: prints results and picks the exit code.
import type { WaitUntil } from '../driver/index.js';
import type { AuthOptions } from './auth.js';
import { AnthropicModel, MISSING_KEY_MESSAGE, type Effort, type ModelClient } from './model.js';
import { readFile } from 'node:fs/promises';
import { variantSummary, type VariantRecord } from './variants.js';
import { savingsLine, verifyWithProbes } from './probe-run.js';

export interface ProbesCliOptions {
  dir: string;
  issue?: string;
  url: string;
  auth: AuthOptions;
  /** A separate identity for the second actor of the two-actors check. */
  authB?: AuthOptions;
  /** Stop starting new criteria after this many seconds (0 or absent: no limit). */
  timeoutSeconds?: number;
  waitUntil?: WaitUntil;
  /** 'only' never makes a model, so no key is read. */
  mode: 'first' | 'only';
  model?: string;
  effort?: Effort;
  maxSteps: number;
  strictDetectors: boolean;
  /** Root-cause variants of confirmed findings (CLI default on). */
  variants?: boolean;
  /** Sequence checks for criteria whose words match (CLI default on). */
  sequences?: boolean;
  /** Per-criterion token budget for the model part (0: none). */
  budgetTokens?: number;
  checkLinks?: boolean;
  confirm?: import('./run.js').Confirm;
  /** Criteria run at once, 1 to 8 (default 1). */
  concurrency?: number;
  /** Test hook: stands in for the Anthropic adapter. */
  makeModel?: () => ModelClient;
  log?: (line: string) => void;
}

async function readVariants(path: string): Promise<VariantRecord[] | undefined> {
  try {
    return (JSON.parse(await readFile(path, 'utf8')) as { variants?: VariantRecord[] }).variants;
  } catch {
    return undefined;
  }
}

/** Exit codes: 1 a criterion was refuted, 2 a criterion needed a model and none was available, else 0. */
export async function runProbesCli(o: ProbesCliOptions): Promise<number> {
  const out = o.log ?? ((l: string) => console.log(l));
  const makeModel = o.makeModel ?? ((): ModelClient => new AnthropicModel({ model: o.model, effort: o.effort }));
  const { runs, stats, modelError } = await verifyWithProbes({
    mode: o.mode,
    dir: o.dir,
    issue: o.issue,
    baseUrl: o.url,
    chrome: process.env.OKPROOF_CHROME,
    waitUntil: o.waitUntil,
    maxSteps: o.maxSteps,
    strictDetectors: o.strictDetectors,
    variants: o.variants,
    sequences: o.sequences,
    budgetTokens: o.budgetTokens,
    checkLinks: o.checkLinks,
    confirm: o.confirm,
    concurrency: o.concurrency,
    ...o.auth,
    authB: o.authB,
    timeoutSeconds: o.timeoutSeconds,
    ...(o.mode === 'first' ? { model: makeModel } : {}),
    log: out,
  });
  let refuted = false;
  for (const run of runs) {
    for (const r of run.results) {
      out(`${r.criterionId}: ${r.verdict}${r.repro ? ` (repro: ${r.repro})` : ''}${r.outcome === 'probes' ? ' [probes, 0 tokens]' : ''}`);
      for (const x of r.findings) out(`  ${x.confirmed ? 'confirmed' : 'unconfirmed'} [${x.severity}] ${x.title}`);
      if (r.repro && o.variants) {
        const saved = await readVariants(r.repro);
        if (saved) out(`  ${variantSummary(saved)}`);
      }
      if (r.verdict === 'inconclusive' && r.summary) out(`  ${r.summary}`);
      refuted ||= r.verdict === 'refuted';
    }
  }
  out(savingsLine(stats, o.mode));
  if (refuted) return 1;
  if (modelError) {
    console.error(modelError === MISSING_KEY_MESSAGE ? `${modelError}\nTo re-run saved repro scripts without a model, add --replay-only. To run only the probes, with no model, add --probes-only.` : modelError);
    return 2;
  }
  return 0;
}
