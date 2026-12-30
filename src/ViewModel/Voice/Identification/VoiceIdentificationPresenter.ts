import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import type { LoadedVoiceIdentification } from './Value/LoadedVoiceIdentification';
import { VoiceIdentificationView } from './Value/VoiceIdentificationView';

/** VoiceIdentificationPresenter - the wording of the voice identification
 * screen: the session recap heading, the subject pseudonym and the closest
 * subject's name. */
export class VoiceIdentificationPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    public getAssociationFailureMessage(): string {
        return this.localization.getLL().voiceIdentification.associateFailed();
    }

    public getConfirmationFailureMessage(): string {
        return this.localization.getLL().voiceIdentification.confirmFailed();
    }

    public getFailureMessage(): string {
        return this.localization.getLL().voiceIdentification.loadFailed();
    }

    public getSaveFailureMessage(): string {
        return this.localization.getLL().voiceIdentification.saveFailed();
    }

    public getView(loaded: LoadedVoiceIdentification): VoiceIdentificationView {
        return new VoiceIdentificationView(
            this.headingFormatter.getTitle(loaded.encounter.getCreatedAt()),
            this.headingFormatter.getDuration(loaded.encounter.getTotalDuration()),
            loaded.summaryParagraphs,
            loaded.closest === null ? null : this.patientFormatter.getSubjectName(loaded.closest),
            this.patientFormatter.getSubjectName(loaded.subject),
            loaded.isProvisional,
        );
    }
}

Container.register(
    VoiceIdentificationPresenter,
    () =>
        new VoiceIdentificationPresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(PatientFormatter),
        ),
);
