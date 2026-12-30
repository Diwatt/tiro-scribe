import type { SubjectNoticeKind } from './SubjectNoticeKind';
import { SubjectSearchViewKind } from './SubjectSearchViewKind';

/** One secondary state of the subject search: title, sentence, optional
 * action and the privacy footer when the state sits on a search screen. */
export class SubjectNoticeView {
    public readonly kind: SubjectSearchViewKind.Notice = SubjectSearchViewKind.Notice;

    public constructor(
        public readonly noticeKind: SubjectNoticeKind,
        public readonly title: string,
        public readonly body: string,
        public readonly actionLabel: string | null = null,
        public readonly privacyNote: string | null = null,
    ) {}
}
