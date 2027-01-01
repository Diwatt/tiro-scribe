import type { QueueBannerView } from '@/ViewModel/Queue/Value/QueueBannerView';
import type { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';

/** The queue screen's view: the waiting encounters and why they wait. */
export class QueueScreenView {
    public constructor(
        public readonly status: QueueBannerView | null,
        public readonly waiting: readonly QueuedEncounterView[],
    ) {}
}
