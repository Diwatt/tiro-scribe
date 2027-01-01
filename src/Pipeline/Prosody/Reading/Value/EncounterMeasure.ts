import type { ArticulationRateAnalyzer } from '../ArticulationRateAnalyzer';
import type { EncounterTimelineMeasurer } from '../EncounterTimelineMeasurer';
import type { ResponseDelayAnalyzer } from '../ResponseDelayAnalyzer';
import type { VoicedCoverageMeasurer } from '../VoicedCoverageMeasurer';

/**
 * EncounterMeasure - the collaborators that measure one encounter over its
 * merged turns and voice activity trace: articulation, response delay,
 * timeline and voiced coverage.
 */
export class EncounterMeasure {
    public constructor(
        public readonly articulationAnalyzer: ArticulationRateAnalyzer,
        public readonly responseDelayAnalyzer: ResponseDelayAnalyzer,
        public readonly timelineMeasurer: EncounterTimelineMeasurer,
        public readonly coverageMeasurer: VoicedCoverageMeasurer,
    ) {}
}
