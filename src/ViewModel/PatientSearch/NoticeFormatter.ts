import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import type { PatientIndexPreparation } from '@/Retrieval';
import { NoticeKind } from './Value/NoticeKind';
import { NoticeView } from './Value/NoticeView';
import { PreparationView } from './Value/PreparationView';

/**
 * NoticeFormatter - the secondary states of docs/DESIGN.md § 2.8: the
 * readiness line, nothing found, a failure or an unavailable embedding model.
 */
export class NoticeFormatter {
    public constructor(private readonly localization: Localization) {}

    public getEmptyView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(NoticeKind.Empty, Ll.subjectSearch.emptyTitle(), Ll.subjectSearch.emptyBody());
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
            Ll.subjectSearch.openModels(),
        );
    }

    public getPreparationNotice(preparation: PatientIndexPreparation): PreparationView | null {
        if (!preparation.isModelAvailable || preparation.nbIndexedEncounters >= preparation.nbTotalEncounters) {
            return null;
        }
        const Ll = this.localization.getLL();
        const label =
            preparation.nbIndexedEncounters === 1
                ? Ll.subjectSearch.partialOne({ total: preparation.nbTotalEncounters })
                : Ll.subjectSearch.partialMany({
                      ready: preparation.nbIndexedEncounters,
                      total: preparation.nbTotalEncounters,
                  });

        return new PreparationView(label, false);
    }

    public getPreparingNotice(): PreparationView {
        return new PreparationView(this.localization.getLL().subjectSearch.preparing(), true);
    }
}

Container.register(NoticeFormatter, () => new NoticeFormatter(Container.get(Localization)));
