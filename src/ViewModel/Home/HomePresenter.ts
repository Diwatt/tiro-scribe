import { Container } from '@/Core/Container';
import { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import type { LoadedEncounterPreview } from '@/ViewModel/Encounter/List/Value/LoadedEncounterPreview';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { HomeScreenView } from './Value/HomeScreenView';
import { HomePatientCard } from './Value/HomePatientCard';
import type { LoadedHome } from './Value/LoadedHome';
import type { LoadedHomePatientCard } from './Value/LoadedHomePatientCard';
import { QueuePanelView } from './Value/QueuePanelView';

/** HomePresenter - the home screen's wording: it assembles the formatter output
 * and the loaded facts into the one view the screen renders. */
export class HomePresenter {
    public constructor(
        private readonly homeFormatter: HomeFormatter,
        private readonly queueFormatter: QueueFormatter,
        private readonly previewFormatter: EncounterPreviewFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly headingFormatter: EncounterHeadingFormatter,
    ) {}

    public getPreviews(sources: readonly LoadedEncounterPreview[]): EncounterPreviewView[] {
        return this.previewFormatter.getPreviews(sources);
    }

    public getSubjectCard(loaded: LoadedHomePatientCard | null): HomePatientCard | null {
        if (loaded === null) {
            return null;
        }
        const date = this.previewFormatter.getPreviewDate(loaded.encounter.getCreatedAt());
        const duration = this.headingFormatter.getDuration(loaded.encounter.getTotalDuration());

        return new HomePatientCard(
            loaded.kind,
            loaded.encounter.getUuid(),
            `${date} · ${duration}`,
            loaded.excerpt,
            loaded.closest === null ? null : this.patientFormatter.getSubjectName(loaded.closest),
        );
    }

    public getView(loaded: LoadedHome): HomeScreenView {
        const queueContent = loaded.queueContent;
        const running = queueContent.running;
        let runningPercent: number | null = null;
        let runningDetail: string | null = null;
        if (running !== null) {
            runningPercent = running.progress.getPercent();
            runningDetail = this.queueFormatter.getRunningDetail(running);
        }
        let freeSpace: string | null = null;
        if (loaded.availableDiskBytes !== null) {
            freeSpace = this.homeFormatter.getFreeSpace(loaded.availableDiskBytes);
        }

        return new HomeScreenView(
            this.homeFormatter.getDateLabel(loaded.nowMs),
            loaded.recent,
            this.getSubjectCard(loaded.patientCard),
            new QueuePanelView(
                queueContent.waiting.length,
                loaded.isCharging,
                runningPercent,
                this.queueFormatter.getRunningTitle(queueContent, loaded.isCharging),
                runningDetail,
            ),
            this.homeFormatter.getDownloadPanel(loaded.installSummary),
            this.homeFormatter.getRecordHero(loaded.installSummary, freeSpace),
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
            Container.get(EncounterHeadingFormatter),
        ),
);
