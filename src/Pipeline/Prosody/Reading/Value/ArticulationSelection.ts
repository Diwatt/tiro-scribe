import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';
import type { ArticulationSample } from './ArticulationSample';

/** Qualified articulation samples of the retained patient merged turns, plus every rejected merged turn. */
export class ArticulationSelection {
    public constructor(
        public readonly samples: readonly ArticulationSample[],
        public readonly rejected: readonly RejectedMeasure[],
    ) {}
}
