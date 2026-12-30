import type { ScenarioGuestView } from './ScenarioGuestView';
import type { ScenarioProgressView } from './ScenarioProgressView';
import type { ScenarioTherapistView } from './ScenarioTherapistView';

/** The whole scenario loader screen model, computed by ScenarioPresenter. */
export class ScenarioLoaderView {
    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly note: string,
        public readonly missingPackTitle: string | null,
        public readonly missingPackBody: string | null,
        public readonly installCommand: string,
        public readonly guests: readonly ScenarioGuestView[],
        public readonly ingestAllLabel: string | null,
        public readonly therapist: ScenarioTherapistView | null,
        public readonly progress: ScenarioProgressView | null,
        public readonly pauseActionLabel: string | null,
        public readonly noticeLabel: string | null,
        public readonly failureLabel: string | null,
        public readonly reloadLabel: string,
        public readonly isRunning: boolean,
        public readonly resetLabel: string,
    ) {}
}
