import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { EncounterPreview } from '@/ViewModel/Encounter/List/Value/EncounterPreview';
import type { ModelInstallSummary } from '@/ViewModel/Models/Value/ModelInstallSummary';
import type { LoadedHomeSubjectCard } from './LoadedHomeSubjectCard';

/** What the home presenter reads to build its view: the clock, the feed
 * lists, the live queue and device readings and the model install summary. */
export class HomeViewReadings {
    public constructor(
        public readonly nowMs: number,
        public readonly recent: readonly EncounterPreview[],
        public readonly subjectCard: LoadedHomeSubjectCard | null,
        public readonly queueContent: QueueContent,
        public readonly isCharging: boolean,
        public readonly availableDiskBytes: number | null,
        public readonly installSummary: ModelInstallSummary,
    ) {}
}
