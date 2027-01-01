import type { Passage } from './Passage';

/**
 * PassageCollection - the top-k fused passages of one search with the total
 * passage and encounter counts of the searched scope, counted in code.
 */
export class PassageCollection {
    public constructor(
        public readonly hits: readonly Passage[],
        public readonly totalPassageCount: number,
        public readonly totalEncounterCount: number,
    ) {}
}
