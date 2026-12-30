import type { EncounterPreview } from '@/ViewModel/Encounter/List/Value/EncounterPreview';
import type { DownloadPanelView } from '@/ViewModel/Home/Value/DownloadPanelView';
import type { RecordHeroView } from '@/ViewModel/Home/Value/RecordHeroView';
import type { HomeSubjectCard } from './HomeSubjectCard';

/** Everything the home screen displays, already worded and counted: the screen only renders it. */
export class HomeScreenView {
    public constructor(
        public readonly dateLabel: string,
        public readonly recent: readonly EncounterPreview[],
        public readonly subjectCard: HomeSubjectCard | null,
        public readonly runningPercent: number | null,
        public readonly runningTitle: string | null,
        public readonly runningDetail: string | null,
        public readonly nbWaitingEncounters: number,
        public readonly isCharging: boolean,
        public readonly installPanel: DownloadPanelView | null,
        public readonly recordHero: RecordHeroView,
    ) {}
}
