import type { ArticulationSelection } from '../../Reading/Value/ArticulationSelection';
import type { PitchSelection } from '../../Reading/Value/PitchSelection';

/** SampleSelection - the pitch turns and articulation samples that survived the reading filters. */
export class SampleSelection {
    public constructor(
        public readonly pitchSelection: PitchSelection,
        public readonly articulationSelection: ArticulationSelection,
    ) {}
}
