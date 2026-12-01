import type { Finding } from './detectors.js';
export interface AttributionOptions {
    baseUrl: string;
    /** Restore the old behaviour: every detector finding counts, wherever it came from. */
    strict?: boolean;
}
/**
 * A detector finding refutes a criterion only if
 *  (a) it appeared after an action the agent took (step 1 or later); what was
 *      already wrong when the page first loaded is not this criterion's doing, and
 *  (b) for failed requests, the URL is on the app's own origin; third-party
 *      failures are warnings (severity 1).
 * Violations the agent reported and replay confirmed are never touched.
 */
export declare function attributeFinding(f: Finding, o: AttributionOptions): Finding;
