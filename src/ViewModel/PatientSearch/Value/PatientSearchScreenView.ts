import { NoticeKind } from './NoticeKind';
import type { PatientSearchView } from './PatientSearchView';
import { PatientSearchViewKind } from './PatientSearchViewKind';
import type { PreparationView } from './PreparationView';

/** The loaded subject search screen: its field, the readiness line and the
 * content under them. */
export class PatientSearchScreenView {
    public constructor(
        public readonly backLabel: string,
        public readonly placeholder: string,
        public readonly content: PatientSearchView,
        public readonly preparation: PreparationView | null = null,
    ) {}

    /** The field stays off only while the search model is missing. */
    public isFieldEnabled(): boolean {
        return !(
            this.content.kind === PatientSearchViewKind.Notice &&
            this.content.noticeKind === NoticeKind.ModelUnavailable
        );
    }
}
