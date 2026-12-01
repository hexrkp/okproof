// A test reporter that only records which test files had a failing test, one path per line, to the file named by
// OKPROOF_FAILED_FILES. scripts/test.mjs reads it to retry just those files. Prints nothing itself.
import { appendFileSync } from 'node:fs';

export default async function* reporter(source) {
  const out = process.env.OKPROOF_FAILED_FILES;
  const seen = new Set();
  for await (const event of source) {
    if (event.type !== 'test:fail' || !out) continue;
    const file = event.data && event.data.file;
    if (file && !seen.has(file)) {
      seen.add(file);
      appendFileSync(out, file + '\n');
    }
  }
}
