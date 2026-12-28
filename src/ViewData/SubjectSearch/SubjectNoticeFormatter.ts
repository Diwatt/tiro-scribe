import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { SubjectIndexPreparation } from '@/Retrieval';
import { SubjectNoticeKind } from './Value/SubjectNoticeKind';
import { SubjectNoticeView } from './Value/SubjectNoticeView';
import { SubjectPreparationReading } from './Value/SubjectPreparationReading';

/**
 * SubjectNoticeFormatter - the secondary states of docs/DESIGN.md § 2.8:
 * preparation, nothing found, a single encounter, a failure or an unavailable
 * embedding model, with the partial readiness notice of the subject.
 */
export class SubjectNoticeFormatter {
    public constructor(private readonly localization: Localization) {}

    public getEmptyView(nbEncounters: number): SubjectNoticeView {
        const Ll = this.translationFunctions();
        const body =
            nbEncounters === 1 ? Ll.subjectSearch.emptyBodyOne() : Ll.subjectSearch.emptyBody({ count: nbEncounters });

        return new SubjectNoticeView(
            SubjectNoticeKind.Empty,
            Ll.subjectSearch.emptyTitle(),
            body,
            null,
            Ll.subjectSearch.passagePrivacyNote(),
        );
    }

    public getFailureView(): SubjectNoticeView {
        const Ll = this.translationFunctions();

        return new SubjectNoticeView(
            SubjectNoticeKind.Failure,
            Ll.subjectSearch.failureTitle(),
            Ll.subjectSearch.failureBody(),
            Ll.shell.retry(),
        );
    }

    public getModelUnavailableView(): SubjectNoticeView {
        const Ll = this.translationFunctions();

        return new SubjectNoticeView(
            SubjectNoticeKind.ModelUnavailable,
            Ll.subjectSearch.modelUnavailableTitle(),
            Ll.subjectSearch.modelUnavailableBody(),
            Ll.shell.retry(),
        );
    }

    public getPreparationNotice(preparation: SubjectIndexPreparation): SubjectPreparationReading | null {
        if (!preparation.isModelAvailable) {
            return null;
        }
        if (preparation.nbIndexedEncounters >= preparation.nbTotalEncounters) {
            return null;
        }
        const Ll = this.translationFunctions();

        return new SubjectPreparationReading(
            this.getPreparationTitle(preparation, Ll),
            this.getPreparationBody(preparation, Ll),
        );
    }

    public getPreparingView(): SubjectNoticeView {
        const Ll = this.translationFunctions();

        return new SubjectNoticeView(
            SubjectNoticeKind.Preparing,
            Ll.subjectSearch.preparingTitle(),
            Ll.subjectSearch.preparingBody(),
        );
    }

    public getSingleEncounterView(): SubjectNoticeView {
        const Ll = this.translationFunctions();

        return new SubjectNoticeView(
            SubjectNoticeKind.SingleEncounter,
            Ll.subjectSearch.singleTitle(),
            Ll.subjectSearch.singleBody(),
        );
    }

    private getPreparationBody(preparation: SubjectIndexPreparation, Ll: TranslationFunctions): string {
        const remaining = preparation.nbTotalEncounters - preparation.nbIndexedEncounters;
        if (remaining === 1) {
            return Ll.subjectSearch.readyDetailOne();
        }

        return Ll.subjectSearch.readyDetailMany({ remaining });
    }

    private getPreparationTitle(preparation: SubjectIndexPreparation, Ll: TranslationFunctions): string {
        if (preparation.nbIndexedEncounters === 1) {
            return Ll.subjectSearch.readyOne({ total: preparation.nbTotalEncounters });
        }

        return Ll.subjectSearch.readyMany({
            ready: preparation.nbIndexedEncounters,
            total: preparation.nbTotalEncounters,
        });
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(SubjectNoticeFormatter, () => new SubjectNoticeFormatter(Container.get(Localization)));
