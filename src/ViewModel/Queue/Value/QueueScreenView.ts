import type { QueueBannerView } from '@/ViewModel/Queue/Value/QueueBannerView';
import type { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import type { RunningEncounterView } from '@/ViewModel/Queue/Value/RunningEncounterView';

/** The queue screen's view: the queue status, its counts, the running
 * encounter and the ones still waiting. */
export class QueueScreenView {
    public constructor(
        public readonly status: QueueBannerView | null,
        public readonly nbQueuedEncounters: number,
        public readonly overallProgress: number,
        public readonly current: RunningEncounterView | null,
        public readonly next: readonly QueuedEncounterView[],
    ) {}
}
