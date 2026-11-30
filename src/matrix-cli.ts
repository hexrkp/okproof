// `okproof matrix --results <file|glob>... [--dir d]... [--json] [--html <file>] [--report-only]`
import { proofDirs, takeSwitch, takeValues } from './args.js';
import { buildMatrix, renderMatrixJson, renderMatrixText, writeMatrixHtml, type MatrixOptions } from './matrix.js';

const USAGE = 'Usage: okproof matrix --results <junit.xml|ctrf.json|glob>... [--dir d]... [--json] [--html <file>] [--report-only]';

export async function runMatrixCommand(list: string[], format: string | undefined, jsonFlag = false, policy: Pick<MatrixOptions, 'minLevel' | 'proofMatchesBase' | 'tagScope' | 'allowQuarantined' | 'strictAssertions'> = {}): Promise<number> {
  try {
    const r = takeValues(list, 'results');
    const d = takeValues(r.rest, 'dir');
    const h = takeValues(d.rest, 'html');
    const ro = takeSwitch(h.rest, 'report-only');
    const json = jsonFlag || ro.rest.includes('--json');
    const others = ro.rest.filter((a) => a !== '--json');
    const unknown = others.find((a) => a.startsWith('--'));
    if (unknown !== undefined) {
      console.error(`Unknown option ${unknown}. ${USAGE}`);
      return 2;
    }
    if (h.values.length > 1) {
      console.error(`--html takes one file. ${USAGE}`);
      return 2;
    }
    if (r.values.length === 0) {
      console.error(`okproof matrix needs --results <junit.xml|ctrf.json|glob>: it reads CI results and runs nothing. ${USAGE}`);
      return 2;
    }
    const m = await buildMatrix({ dirs: proofDirs(d.values, others[0]), results: r.values, format, ...policy });
    if (h.values[0] !== undefined) await writeMatrixHtml(h.values[0], m);
    if (json) console.log(renderMatrixJson(m));
    else console.log(renderMatrixText(m));
    return ro.on || m.ok ? 0 : 1;
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
}
