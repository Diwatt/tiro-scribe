import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import type { LoadedPatientIdentification } from './Value/LoadedPatientIdentification';
import { PatientIdentificationView } from './Value/PatientIdentificationView';

/** PatientIdentificationPresenter - the wording of the patient identification
 * screen: the session recap heading, the patient pseudonym and the closest
 * patient's name. */
export class PatientIdentificationPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    public getAssociationFailureMessage(): string {
        return this.localization.getLL().patientIdentification.associateFailed();
    }

    public getConfirmationFailureMessage(): string {
        return this.localization.getLL().patientIdentification.confirmFailed();
    }

    public getFailureMessage(): string {
        return this.localization.getLL().patientIdentification.loadFailed();
    }

    public getSaveFailureMessage(): string {
        return this.localization.getLL().patientIdentification.saveFailed();
    }

    public getView(loaded: LoadedPatientIdentification): PatientIdentificationView {
        return new PatientIdentificationView(
            this.headingFormatter.getTitle(loaded.encounter.getCreatedAt()),
            this.headingFormatter.getDuration(loaded.encounter.getTotalDuration()),
            loaded.summaryParagraphs,
            loaded.closest === null ? null : this.patientFormatter.getPatientName(loaded.closest),
            this.patientFormatter.getPatientName(loaded.patient),
            loaded.isProvisional,
        );
    }
}

Container.register(
    PatientIdentificationPresenter,
    () =>
        new PatientIdentificationPresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(PatientFormatter),
        ),
);
