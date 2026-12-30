import type { QueueStatus } from '@/ViewModel/Queue/Value/QueueStatus';
import type { QueuedEncounter } from '@/ViewModel/Queue/Value/QueuedEncounter';
import type { RunningEncounter } from '@/ViewModel/Queue/Value/RunningEncounter';

/** The queue screen's view: the queue status, its counts, the running
 * encounter and the ones still waiting. */
export class QueueScreenView {
    public constructor(
        public readonly status: QueueStatus | null,
        public readonly nbQueuedEncounters: number,
        public readonly overallProgress: number,
        public readonly current: RunningEncounter | null,
        public readonly next: readonly QueuedEncounter[],
    ) {}
}
