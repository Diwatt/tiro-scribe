import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import type { ModelInstallSummary } from '@/ViewModel/ModelCatalog/Value/ModelInstallSummary';
import type { LoadedHomePatientCard } from './LoadedHomePatientCard';

/** What the home presenter reads to build its view: the clock, the feed
 * lists, the live queue and device readings and the model install summary. */
export class LoadedHome {
    public constructor(
        public readonly nowMs: number,
        public readonly recent: readonly EncounterPreviewView[],
        public readonly patientCard: LoadedHomePatientCard | null,
        public readonly queueContent: QueueContent,
        public readonly isCharging: boolean,
        public readonly availableDiskBytes: number | null,
        public readonly installSummary: ModelInstallSummary,
    ) {}
}
