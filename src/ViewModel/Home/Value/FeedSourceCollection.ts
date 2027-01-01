import type { PipelineLifecycle, StepCompletionAnnouncer } from '@/Pipeline';
import type { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';
import type { QueueState } from '@/ViewModel/Queue/QueueState';
import type { HomePatientCardLoader } from '../HomePatientCardLoader';

/** What the home feed reads and follows: the two loaders that produce its rows,
 * the live queue and the pipeline events that make it reread them. */
export class FeedSourceCollection {
    public constructor(
        public readonly previewLoader: EncounterPreviewLoader,
        public readonly patientCardLoader: HomePatientCardLoader,
        public readonly queue: QueueState,
        public readonly lifecycle: PipelineLifecycle,
        public readonly stepCompletion: StepCompletionAnnouncer,
    ) {}
}
