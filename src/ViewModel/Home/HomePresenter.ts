import { Container } from '@/Core/Container';
import { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import type { EncounterPreview } from '@/ViewModel/Encounter/List/Value/EncounterPreview';
import type { EncounterPreviewSource } from '@/ViewModel/Encounter/List/Value/EncounterPreviewSource';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { HomeScreenView } from './Value/HomeScreenView';
import { HomeSubjectCard } from './Value/HomeSubjectCard';
import type { HomeViewReadings } from './Value/HomeViewReadings';
import type { LoadedHomeSubjectCard } from './Value/LoadedHomeSubjectCard';

/** HomePresenter - the home screen's wording: it assembles the formatter output
 * and the live readings into the one view the screen renders. */
export class HomePresenter {
    public constructor(
        private readonly homeFormatter: HomeFormatter,
        private readonly queueFormatter: QueueFormatter,
        private readonly previewFormatter: EncounterPreviewFormatter,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    public getPreviews(sources: readonly EncounterPreviewSource[]): EncounterPreview[] {
        return this.previewFormatter.getPreviews(sources);
    }

    public getSubjectCard(loaded: LoadedHomeSubjectCard | null): HomeSubjectCard | null {
        if (loaded === null) {
            return null;
        }

        return new HomeSubjectCard(
            loaded.kind,
            loaded.encounter.getUuid(),
            this.previewFormatter.getPreviewDate(loaded.encounter.getCreatedAt()),
            loaded.excerpt,
            loaded.closest === null ? null : this.patientFormatter.getSubjectName(loaded.closest),
        );
    }

    public getView(readings: HomeViewReadings): HomeScreenView {
        const queueContent = readings.queueContent;
        const running = queueContent.running;
        let runningPercent: number | null = null;
        let runningDetail: string | null = null;
        if (running !== null) {
            runningPercent = running.progress.getPercent();
            runningDetail = this.queueFormatter.getRunningDetail(running);
        }
        let freeSpace: string | null = null;
        if (readings.availableDiskBytes !== null) {
            freeSpace = this.homeFormatter.getFreeSpace(readings.availableDiskBytes);
        }

        return new HomeScreenView(
            this.homeFormatter.getDateLabel(readings.nowMs),
            readings.recent,
            this.getSubjectCard(readings.subjectCard),
            runningPercent,
            this.queueFormatter.getRunningTitle(queueContent, readings.isCharging),
            runningDetail,
            queueContent.waiting.length,
            readings.isCharging,
            this.homeFormatter.getDownloadPanel(readings.installSummary),
            this.homeFormatter.getRecordHero(readings.installSummary, freeSpace),
        );
    }
}

Container.register(
    HomePresenter,
    () =>
        new HomePresenter(
            Container.get(HomeFormatter),
            Container.get(QueueFormatter),
            Container.get(EncounterPreviewFormatter),
            Container.get(PatientFormatter),
        ),
);
