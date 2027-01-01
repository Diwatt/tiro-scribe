import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { NoteView } from './Value/NoteView';
import type { LoadedNote } from './Value/LoadedNote';

/** NotePresenter - the wording around the notes and the comparison offered with them. */
export class NotePresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly sampleContent: SampleContent,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().encounterScreen.loadFailed();
    }

    public getSubtitle(loaded: LoadedNote): string {
        const patientName = this.patientFormatter.getPatientName(loaded.patient);

        return `${patientName} · ${this.headingFormatter.getTitle(loaded.encounter.getCreatedAt())}`;
    }

    public getView(loaded: LoadedNote): NoteView {
        return new NoteView(this.getSubtitle(loaded), this.sampleContent.isShown());
    }
}

Container.register(
    NotePresenter,
    () =>
        new NotePresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(PatientFormatter),
            Container.get(SampleContent),
        ),
);
