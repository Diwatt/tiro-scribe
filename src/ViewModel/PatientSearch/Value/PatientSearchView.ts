import type { NoticeView } from './NoticeView';
import type { ResultsView } from './ResultsView';
import type { StartView } from './StartView';

/** The content currently shown under the subject search field. */
export type PatientSearchView = StartView | ResultsView | NoticeView;
