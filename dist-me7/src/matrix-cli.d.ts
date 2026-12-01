import { type MatrixOptions } from './matrix.js';
export declare function runMatrixCommand(list: string[], format: string | undefined, jsonFlag?: boolean, policy?: Pick<MatrixOptions, 'minLevel' | 'proofMatchesBase' | 'tagScope' | 'allowQuarantined' | 'strictAssertions'>): Promise<number>;
