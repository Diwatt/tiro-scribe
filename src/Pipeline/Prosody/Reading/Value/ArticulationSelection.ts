import type { ArticulationSample } from './ArticulationSample';
import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';

/** The retained patient acts' qualified articulation samples, plus every rejected act. */
export class ArticulationSelection {
    public constructor(
        public readonly samples: readonly ArticulationSample[],
        public readonly rejected: readonly RejectedMeasure[],
    ) {}
}
