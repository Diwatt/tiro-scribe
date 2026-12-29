import type { ScenarioGuestReading } from './ScenarioGuestReading';
import type { ScenarioProgressReading } from './ScenarioProgressReading';
import type { ScenarioTherapistReading } from './ScenarioTherapistReading';

/** The whole scenario loader screen model, computed by ScenarioFormatter. */
export class ScenarioLoaderView {
    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly note: string,
        public readonly missingPackTitle: string | null,
        public readonly missingPackBody: string | null,
        public readonly installCommand: string,
        public readonly guests: readonly ScenarioGuestReading[],
        public readonly ingestAllLabel: string | null,
        public readonly therapist: ScenarioTherapistReading | null,
        public readonly progress: ScenarioProgressReading | null,
        public readonly pauseActionLabel: string | null,
        public readonly noticeLabel: string | null,
        public readonly failureLabel: string | null,
        public readonly reloadLabel: string,
        public readonly isRunning: boolean,
    ) {}
}
