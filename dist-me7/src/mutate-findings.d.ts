import type { ProofFile } from './proof.js';
export interface MutateFinding {
    id?: string;
    message: string;
}
export declare function mutateFindings(dir: string, proof: ProofFile, allowSurvivors?: boolean): Promise<MutateFinding[]>;
