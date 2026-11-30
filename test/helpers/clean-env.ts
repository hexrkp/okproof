// Hermetic environment for spawned CLIs: nothing the CI runner (or a developer shell) exports under
// GITHUB_*, OKPROOF_*, GH_TOKEN, ANTHROPIC_API_KEY or CI may leak into a test. `extra` is applied last;
// an `undefined` value removes the key.
export function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('GITHUB_') || k.startsWith('OKPROOF_') || k === 'GH_TOKEN' || k === 'ANTHROPIC_API_KEY' || k === 'CI' || k === 'RUNNER_TEMP') continue;
    env[k] = v;
  }
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  return env;
}
