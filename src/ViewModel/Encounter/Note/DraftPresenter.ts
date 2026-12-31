import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { DraftView } from './Value/DraftView';
import type { LoadedDraft } from './Value/LoadedDraft';

/** DraftPresenter - the wording around the notes; it never claims a text is saved when it is not. */
export class DraftPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly sampleContent: SampleContent,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().encounterScreen.loadFailed();
    }

    public getSubtitle(loaded: LoadedDraft): string {
        const patientName = this.patientFormatter.getSubjectName(loaded.subject);

        return `${patientName} · ${this.headingFormatter.getTitle(loaded.encounter.getCreatedAt())}`;
    }

    public getView(loaded: LoadedDraft, isPersisted: boolean): DraftView {
        const encounterNote = this.localization.getLL().encounterNote;

        return new DraftView(
            this.getSubtitle(loaded),
            isPersisted ? encounterNote.saved() : encounterNote.notSaved(),
            isPersisted ? encounterNote.footnote() : encounterNote.footnoteSample(),
            !isPersisted && this.sampleContent.isShown(),
        );
    }
}

Container.register(
    DraftPresenter,
    () =>
        new DraftPresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(PatientFormatter),
            Container.get(SampleContent),
        ),
);
