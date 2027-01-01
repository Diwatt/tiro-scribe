import dayjs from 'dayjs';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary } from '@/Entity';
import { Localization } from '@/Localization';
import { type Clock, SystemClock } from '@/Pipeline';
import type { PastEncounterView } from '@/ViewModel/Patient/Sheet/Value/PastEncounterView';
import { PatientSheetView } from '@/ViewModel/Patient/Sheet/Value/PatientSheetView';
import { PatientIdentityView } from '@/ViewModel/PatientIdentity/Value/PatientIdentityView';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { LastEncounterView } from './Value/LastEncounterView';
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
        const encounters = loaded.encounters.map((candidate) => candidate.encounter);
        const isYearShown = this.isYearShown(encounters);
        const name = this.patientFormatter.getPatientName(loaded.patient);

        return new PatientSheetView(
            new PatientIdentityView(
                loaded.patientUuid,
                name,
                this.patientFormatter.getInitial(name),
                this.patientFormatter.getHistoryLabel(encounters, isYearShown),
            ),
            loaded.encounters.length,
            this.patientFormatter.getFacts(encounters),
            new LastEncounterView(
                lastEncounter?.encounter.getUuid() ?? null,
                this.getLastAgo(lastEncounter),
                lastEncounter === null ? '' : this.patientFormatter.getLastTitle(lastEncounter.encounter, isYearShown),
                this.getLastSummary(loaded.lastSummary),
            ),
            this.getRows(loaded.encounters, isYearShown),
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

    /** The encounters before the last one, each told by its distance to the one that followed. */
    private getRows(encountersNewestFirst: readonly LoadedPatientEncounter[], isYearShown: boolean): PastEncounterView[] {
        return encountersNewestFirst
            .slice(1)
            .map((candidate, index) =>
                this.patientFormatter.getRow(
                    candidate.encounter,
                    candidate.openingWords,
                    candidate.isReadable,
                    (encountersNewestFirst[index] as LoadedPatientEncounter).encounter,
                    isYearShown,
                ),
            );
    }

    /** The year shows as soon as one encounter is not from the current one. */
    private isYearShown(encounters: readonly Encounter[]): boolean {
        const currentYear = dayjs(this.clock.now()).year();

        return encounters.some((encounter) => encounter.getCreatedAt().local().year() !== currentYear);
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
