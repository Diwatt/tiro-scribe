import type { NoticeKind } from './NoticeKind';
import { PatientSearchViewKind } from './PatientSearchViewKind';

/** One secondary state of the subject search: title, sentence, optional
 * action and the privacy footer when the state sits on a search screen. */
export class NoticeView {
    public readonly kind: PatientSearchViewKind.Notice = PatientSearchViewKind.Notice;

    public constructor(
        public readonly noticeKind: NoticeKind,
        public readonly title: string,
        public readonly body: string,
        public readonly actionLabel: string | null = null,
        public readonly privacyNote: string | null = null,
    ) {}
}
