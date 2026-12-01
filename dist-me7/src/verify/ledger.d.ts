import type { ProofFile } from '../proof.js';
import type { Ledger } from '../ledger.js';
import type { VerifyFile } from './types.js';
/** Hash of a proof file's criteria (id and text), so verifier results can be tied to them. */
export declare function criteriaHash(proof: ProofFile): string;
export declare function readVerifyFile(dir: string, issue: string): Promise<VerifyFile | undefined>;
export declare function applyVerifyFile(ledger: Ledger, file: VerifyFile): Ledger;
