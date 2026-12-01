import { type ReviewOptions } from './review.js';
export declare function runReviewCommand(list: string[], format: string | undefined, jsonFlag?: boolean, policy?: Pick<ReviewOptions, 'minLevel' | 'proofMatchesBase' | 'tagScope' | 'allowQuarantined' | 'strictAssertions'>): Promise<number>;
