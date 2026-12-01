import type { Ledger } from './ledger.js';
export declare const LEDGER_PREDICATE_TYPE = "https://okproof.dev/attestation/ledger/v1";
export declare const STATEMENT_TYPE = "https://in-toto.io/Statement/v1";
export interface LedgerFile {
    /** File name, for example ledger-142.json. */
    name: string;
    /** The exact bytes that were written (the digest is over these). */
    bytes: string;
    ledger: Ledger;
}
export interface AttestationContext {
    /** "proven" or "not-proven": the gate's verdict for the whole run. */
    result: 'proven' | 'not-proven';
    /** owner/name */
    repository: string;
    /** 40-hex commit the ledgers describe. */
    commit: string;
    /** The workflow run URL. */
    runUrl?: string;
    version?: string;
}
export declare const sha256: (text: string) => string;
export declare function buildPredicate(files: LedgerFile[], ctx: AttestationContext): Record<string, unknown>;
export declare function buildStatement(files: LedgerFile[], ctx: AttestationContext): Record<string, unknown>;
export declare function readLedgerFiles(dir: string): Promise<LedgerFile[]>;
/** Writes okproof-attestation.statement.json and .predicate.json into outDir; returns their paths and the ledger paths. */
export declare function emitAttestation(dir: string, outDir: string, ctx: AttestationContext): Promise<{
    statement: string;
    predicate: string;
    ledgers: string[];
}>;
type Exec = (cmd: string, args: string[]) => {
    status: number;
    stdout: string;
    stderr: string;
};
export interface VerifyResult {
    ok: boolean;
    lines: string[];
}
/**
 * `gh attestation verify <file> --repo R --predicate-type T --format json`, then: the predicate
 * must list this file's digest, and its result is reported. ok only when the signature verifies,
 * the digest is listed, and the result is "proven".
 */
export interface VerifyPins {
    /** owner/repo/.github/workflows/file.yml: the workflow that must have signed. */
    signerWorkflow?: string;
    /** refs/heads/main or refs/tags/vX: the ref the signing run must have been on. */
    sourceRef?: string;
}
export declare function verifyLedger(file: string, repo: string, exec?: Exec, pins?: VerifyPins): Promise<VerifyResult>;
/** okproof attestation verify <ledger.json> --repo owner/name */
export declare function runAttestationCommand(argv: string[]): Promise<number>;
export {};
