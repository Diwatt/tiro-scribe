import dayjs from 'dayjs';
import { Container } from '@/Core/Container';
import type { EncounterSummary } from '@/Entity';
import { Localization } from '@/Localization';
import { type Clock, SystemClock } from '@/Pipeline';
import type { EncounterRow } from '@/ViewModel/Patient/Sheet/Value/EncounterRow';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { PatientSheetView } from '@/ViewModel/Patient/Sheet/Value/PatientSheetView';
import type { LoadedPatientEncounter } from './Value/LoadedPatientEncounter';
import type { LoadedPatientSheet } from './Value/LoadedPatientSheet';

/** PatientSheetPresenter - the wording of one patient's sheet: the subject
 * heading, its facts, the last encounter with its summary and the earlier rows. */
export class PatientSheetPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly patientFormatter: PatientFormatter,
        private readonly clock: Clock,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().patientSheet.loadFailed();
    }

    public getView(loaded: LoadedPatientSheet): PatientSheetView {
        const lastEncounter = loaded.getLastEncounter();
        const name = this.patientFormatter.getSubjectName(loaded.subject);

        return new PatientSheetView(
            loaded.patientUuid,
            name,
            this.patientFormatter.getInitial(name),
            this.patientFormatter.getRecognisedLabel(loaded.encounters.length),
            loaded.encounters.length,
            this.patientFormatter.getFacts(loaded.encounters.map((candidate) => candidate.encounter)),
            lastEncounter?.encounter.getUuid() ?? null,
            this.getLastAgo(lastEncounter),
            this.getLastTitle(lastEncounter),
            this.getLastSummary(loaded.lastSummary),
            this.getRows(loaded.getPreviousEncounters()),
            loaded.memorableLabel,
        );
    }

    private getLastAgo(lastEncounter: LoadedPatientEncounter | null): string {
        if (lastEncounter === null) {
            return '';
        }

        return this.patientFormatter.getAgo(lastEncounter.encounter.getCreatedAt(), dayjs(this.clock.now()));
    }

    private getLastSummary(lastSummary: EncounterSummary | null): string {
        if (lastSummary === null || !lastSummary.isSummarized()) {
            return '';
        }

        return lastSummary.getText();
    }

    private getLastTitle(lastEncounter: LoadedPatientEncounter | null): string {
        if (lastEncounter === null) {
            return '';
        }

        return this.patientFormatter.getTitle(lastEncounter.encounter);
    }

    private getRows(previousEncounters: readonly LoadedPatientEncounter[]): EncounterRow[] {
        return previousEncounters.map((candidate) =>
            this.patientFormatter.getRow(candidate.encounter, candidate.openingWords, candidate.isReadable),
        );
    }
}

Container.register(
    PatientSheetPresenter,
    () =>
        new PatientSheetPresenter(
            Container.get(Localization),
            Container.get(PatientFormatter),
            Container.get(SystemClock),
        ),
);
