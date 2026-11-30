// `okproof review [--base <ref>] --results <file|glob>... [--dir d]... [--json] [--md]`
import { proofDirs, takeValues } from './args.js';
import { buildReview, renderReviewMarkdown, type ReviewOptions } from './review.js';

export async function runReviewCommand(list: string[], format: string | undefined, jsonFlag = false, policy: Pick<ReviewOptions, 'minLevel' | 'proofMatchesBase' | 'tagScope' | 'allowQuarantined' | 'strictAssertions'> = {}): Promise<number> {
  try {
    const r = takeValues(list, 'results');
    const b = takeValues(r.rest, 'base');
    const d = takeValues(b.rest, 'dir');
    const json = jsonFlag || d.rest.includes('--json');
    const positional = d.rest.filter((a) => !a.startsWith('--'))[0];
    if (r.values.length === 0) {
      console.error('okproof review needs --results <junit.xml|ctrf.json|glob>: it reads CI results and runs nothing.');
      return 2;
    }
    const review = await buildReview({ dirs: proofDirs(d.values, positional), results: r.values, base: b.values[0], format, ...policy });
    if (json) console.log(JSON.stringify({ command: 'review', ...review }));
    else console.log(renderReviewMarkdown(review));
    return 0;
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
}
