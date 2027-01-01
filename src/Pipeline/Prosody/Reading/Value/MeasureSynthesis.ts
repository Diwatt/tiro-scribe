import type { ProsodyMeasureAggregator } from '../../Measure/ProsodyMeasureAggregator';
import type { ProsodyTrackSetBuilder } from '../../Measure/ProsodyTrackSetBuilder';
import type { RejectedMeasureFinder } from '../../Measure/RejectedMeasureFinder';
import type { VoiceRegisterClassifier } from '../VoiceRegisterClassifier';

/**
 * MeasureSynthesis - the collaborators that turn the measured samples into
 * the reading: the measure values, the rejected samples, the curves and the
 * voice registers.
 */
export class MeasureSynthesis {
    public constructor(
        public readonly aggregator: ProsodyMeasureAggregator,
        public readonly rejectedFinder: RejectedMeasureFinder,
        public readonly trackBuilder: ProsodyTrackSetBuilder,
        public readonly voiceRegistryClassifier: VoiceRegisterClassifier,
    ) {}
}
