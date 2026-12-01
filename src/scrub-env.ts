// A process environment without the variables whose names look like secrets. Used for commands that run code the
// operator did not write (a repro command from a findings file, the test command of a pull request in diff,
// revert-check and mutate), so a token exported to the job is not handed to it.

const SECRET_PARTS = ['TOKEN', 'SECRET', 'PASSWORD', 'PASSWD', 'CREDENTIAL', 'PRIVATE_KEY', 'API_KEY', 'APIKEY', 'ACCESS_KEY', 'AUTH', 'COOKIE', 'SESSION'];
const SECRET_PREFIXES = ['GITHUB_TOKEN', 'NPM_', 'AWS_', 'AZURE_', 'GOOGLE_', 'ANTHROPIC', 'OPENAI', 'OKPROOF_ANTHROPIC'];

/** Everything except variables whose upper-cased name contains a secret word or starts with a credential prefix. */
export function scrubEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    const name = k.toUpperCase();
    if (SECRET_PARTS.some((p) => name.includes(p)) || SECRET_PREFIXES.some((p) => name.startsWith(p))) continue;
    out[k] = v;
  }
  return out;
}
