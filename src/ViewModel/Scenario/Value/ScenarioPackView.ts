import type { MissingPackView } from './MissingPackView';
import type { PackControlView } from './PackControlView';
import type { PackHeadingView } from './PackHeadingView';
import type { ScenarioGuestView } from './ScenarioGuestView';
import type { ScenarioProgressView } from './ScenarioProgressView';
import type { ScenarioTherapistView } from './ScenarioTherapistView';

/** The whole scenario loader screen model, computed by ScenarioPresenter. */
export class ScenarioPackView {
    public constructor(
        public readonly heading: PackHeadingView,
        public readonly missingPack: MissingPackView,
        public readonly installCommand: string,
        public readonly guests: readonly ScenarioGuestView[],
        public readonly therapist: ScenarioTherapistView | null,
        public readonly progress: ScenarioProgressView | null,
        public readonly control: PackControlView,
    ) {}
}
