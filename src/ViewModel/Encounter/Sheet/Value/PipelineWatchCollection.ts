import type { PipelineActivity, PipelineLifecycle } from '@/Pipeline';
import type { QueueState } from '@/ViewModel/Queue/QueueState';

/** The pipeline the sheet follows: the live queue reading, the activity and the
 * lifecycle events that reread the encounter. */
export class PipelineWatchCollection {
    public constructor(
        public readonly queue: QueueState,
        public readonly activity: PipelineActivity,
        public readonly lifecycle: PipelineLifecycle,
    ) {}
}
