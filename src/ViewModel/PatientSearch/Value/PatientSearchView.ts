import type { NoticeView } from './NoticeView';
import type { CompletedSearchView } from './CompletedSearchView';
import type { StartView } from './StartView';

/** The content currently shown under the subject search field. */
export type PatientSearchView = StartView | CompletedSearchView | NoticeView;
