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

        return new NoticeView(NoticeKind.Empty, Ll.patientSearch.emptyTitle(), Ll.patientSearch.emptyBody());
    }

    public getFailureTitle(): string {
        return this.localization.getLL().patientSearch.failureTitle();
    }

    public getFailureView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(
            NoticeKind.Failure,
            Ll.patientSearch.failureTitle(),
            Ll.patientSearch.failureBody(),
            Ll.shell.retry(),
        );
    }

    public getModelUnavailableView(): NoticeView {
        const Ll = this.localization.getLL();

        return new NoticeView(
            NoticeKind.ModelUnavailable,
            Ll.patientSearch.modelUnavailableTitle(),
            Ll.patientSearch.modelUnavailableBody(),
            Ll.patientSearch.openModels(),
        );
    }

    public getPreparationNotice(preparation: PatientIndexPreparation): PreparationView | null {
        if (!preparation.isModelAvailable || preparation.nbIndexedEncounters >= preparation.nbTotalEncounters) {
            return null;
        }
        const Ll = this.localization.getLL();
        const label =
            preparation.nbIndexedEncounters === 1
                ? Ll.patientSearch.partialOne({ total: preparation.nbTotalEncounters })
                : Ll.patientSearch.partialMany({
                      ready: preparation.nbIndexedEncounters,
                      total: preparation.nbTotalEncounters,
                  });

        return new PreparationView(label, false);
    }

    public getPreparingNotice(): PreparationView {
        return new PreparationView(this.localization.getLL().patientSearch.preparing(), true);
    }
}

Container.register(NoticeFormatter, () => new NoticeFormatter(Container.get(Localization)));
