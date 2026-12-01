// Replays recorded actions with no model. This is what turns a model's claim
// into evidence: a violation only counts if its assertion fails again here.
import { execute, isAssertion } from './actions.js';
import { Detectors } from './detectors.js';
import { gotoOriginRefusal, validateBaseUrl } from './safety.js';
export async function replay(actions, page, opts) {
    validateBaseUrl(opts.baseUrl); // http(s) only; the loopback rule for repro-sourced URLs is applied in replayOnly
    const detectors = new Detectors(page, { baseUrl: opts.baseUrl, checkLinks: opts.checkLinks });
    const result = { steps: [], findings: [], assertionFailed: new Map() };
    for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        if (action.type === 'goto') {
            // A repro file is data from the repository: it must not steer the replay to another host.
            const error = gotoOriginRefusal(opts.baseUrl, action.url);
            if (error) {
                result.steps.push({ index: i, action, ran: false, error });
                result.abortedAt = i;
                result.abortReason = error;
                result.refusedOrigin = true;
                break;
            }
        }
        const r = await execute(page, action, { baseUrl: opts.baseUrl, resolveByLabel: true });
        result.steps.push({ index: i, action, ran: r.ran, error: r.error, passed: r.passed, message: r.message });
        if (!r.ran) {
            result.abortedAt = i;
            result.abortReason = r.error;
            if (r.refusedOrigin)
                result.refusedOrigin = true;
            break;
        }
        if (action.type === 'offline')
            detectors.offline = action.on;
        if (isAssertion(action)) {
            result.assertionFailed.set(i, r.passed === false);
            if (r.passed === false)
                await opts.onAssertionFailed?.(i, page).catch(() => undefined);
        }
        result.findings.push(...(await detectors.run(i)));
    }
    return result;
}
