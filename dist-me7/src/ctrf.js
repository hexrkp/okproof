import { MAX_RESULTS_BYTES } from './junit.js';
function statusOf(t) {
    switch (t.status) {
        case 'passed':
            return t.flaky === true || (t.retries ?? 0) > 0 ? 'flaky' : 'passed';
        case 'failed':
            return 'failed';
        case 'skipped':
        case 'pending':
            return 'skipped';
        default:
            return 'other';
    }
}
function evidenceOf(t, status) {
    const atts = Array.isArray(t.attachments) ? t.attachments : [];
    const usable = atts.filter((a) => typeof a?.path === 'string' && a.path !== '');
    const wanted = usable.find((a) => /trace|screenshot/i.test(`${a.name ?? ''} ${a.contentType ?? ''} ${a.path}`));
    if (wanted?.path)
        return wanted.path;
    const seconds = typeof t.duration === 'number' && Number.isFinite(t.duration) ? ` in ${(t.duration / 1000).toFixed(1)}s` : '';
    const where = t.filePath ? ` (${t.filePath})` : '';
    return `${status}${seconds}${where}`;
}
export function parseCTRF(input) {
    let doc = input;
    if (typeof input === 'string') {
        if (input.length > MAX_RESULTS_BYTES) {
            throw new Error(`CTRF results are larger than ${MAX_RESULTS_BYTES / (1024 * 1024)} MB; refusing to parse them.`);
        }
        try {
            doc = JSON.parse(input);
        }
        catch (err) {
            throw new Error(`Not valid CTRF JSON: ${err.message}`);
        }
    }
    const tests = doc?.results?.tests;
    if (!Array.isArray(tests)) {
        throw new Error('Not a CTRF report: expected results.tests to be an array.');
    }
    return tests.map((t) => {
        const status = statusOf(t);
        const n = t.extra?.assertions;
        const assertions = typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : undefined;
        // CTRF carries the suite as a string (older readers) or an array of names, outermost first.
        const suite = Array.isArray(t.suite) ? t.suite.filter((s) => typeof s === 'string' && s !== '').join(' > ') : typeof t.suite === 'string' ? t.suite : '';
        return {
            title: t.name ?? '',
            status,
            evidence: evidenceOf(t, status),
            ...(assertions !== undefined ? { assertions } : {}),
            ...(typeof t.filePath === 'string' && t.filePath !== '' ? { file: t.filePath } : {}),
            ...(suite !== '' ? { suite } : {}),
        };
    });
}
