import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { PatientIndexPreparation } from '@/Retrieval';
import { NoticeKind } from './Value/NoticeKind';
import { NoticeView } from './Value/NoticeView';
import { PreparationView } from './Value/PreparationView';

/**
 * NoticeFormatter - the secondary states of docs/DESIGN.md § 2.8:
 * preparation, nothing found, a single encounter, a failure or an unavailable
 * embedding model, with the partial readiness notice of the subject.
 */
export class NoticeFormatter {
    public constructor(private readonly localization: Localization) {}

    public getEmptyView(nbEncounters: number): NoticeView {
        const Ll = this.localization.getLL();
        const body =
            nbEncounters === 1 ? Ll.subjectSearch.emptyBodyOne() : Ll.subjectSearch.emptyBody({ count: nbEncounters });

        return new NoticeView(
            NoticeKind.Empty,
            Ll.subjectSearch.emptyTitle(),
            body,
            null,
            Ll.subjectSearch.passagePrivacyNote(),
        );
    }

    public getFailureTitle(): string {
        return this.localization.getLL().subjectSearch.failureTitle();
    }

    public getFailureView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(
            NoticeKind.Failure,
            Ll.subjectSearch.failureTitle(),
            Ll.subjectSearch.failureBody(),
            Ll.shell.retry(),
        );
    }

    public getModelUnavailableView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(
            NoticeKind.ModelUnavailable,
            Ll.subjectSearch.modelUnavailableTitle(),
            Ll.subjectSearch.modelUnavailableBody(),
            Ll.shell.retry(),
        );
    }

    public getPreparationNotice(preparation: PatientIndexPreparation): PreparationView | null {
        if (!preparation.isModelAvailable) {
            return null;
        }
        if (preparation.nbIndexedEncounters >= preparation.nbTotalEncounters) {
            return null;
        }
        const Ll = this.localization.getLL();

        return new PreparationView(
            this.getPreparationTitle(preparation, Ll),
            this.getPreparationBody(preparation, Ll),
        );
    }

    public getPreparingView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(
            NoticeKind.Preparing,
            Ll.subjectSearch.preparingTitle(),
            Ll.subjectSearch.preparingBody(),
        );
    }

    public getSingleEncounterView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(
            NoticeKind.SingleEncounter,
            Ll.subjectSearch.singleTitle(),
            Ll.subjectSearch.singleBody(),
        );
    }

    private getPreparationBody(preparation: PatientIndexPreparation, Ll: TranslationFunctions): string {
        const remaining = preparation.nbTotalEncounters - preparation.nbIndexedEncounters;
        if (remaining === 1) {
            return Ll.subjectSearch.readyDetailOne();
        }

        return Ll.subjectSearch.readyDetailMany({ remaining });
    }

    private getPreparationTitle(preparation: PatientIndexPreparation, Ll: TranslationFunctions): string {
        if (preparation.nbIndexedEncounters === 1) {
            return Ll.subjectSearch.readyOne({ total: preparation.nbTotalEncounters });
        }

        return Ll.subjectSearch.readyMany({
            ready: preparation.nbIndexedEncounters,
            total: preparation.nbTotalEncounters,
        });
    }
}

Container.register(NoticeFormatter, () => new NoticeFormatter(Container.get(Localization)));
