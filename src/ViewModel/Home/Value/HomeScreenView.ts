import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import type { DownloadPanelView } from '@/ViewModel/Home/Value/DownloadPanelView';
import type { RecordHeroView } from '@/ViewModel/Home/Value/RecordHeroView';
import type { HomePatientCard } from './HomePatientCard';
import type { QueuePanelView } from './QueuePanelView';

/** Everything the home screen displays, already worded and counted: the screen only renders it. */
export class HomeScreenView {
    public constructor(
        public readonly dateLabel: string,
        public readonly recent: readonly EncounterPreviewView[],
        public readonly patientCard: HomePatientCard | null,
        public readonly queue: QueuePanelView,
        public readonly installPanel: DownloadPanelView | null,
        public readonly recordHero: RecordHeroView,
    ) {}
}
