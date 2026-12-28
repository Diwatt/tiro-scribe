import type { SubjectAskView } from './SubjectAskView';
import type { SubjectEvolutionView } from './SubjectEvolutionView';
import type { SubjectNoticeView } from './SubjectNoticeView';
import type { SubjectPassagesView } from './SubjectPassagesView';

/** The screen model currently shown by the subject search route. */
export type SubjectSearchReading = SubjectAskView | SubjectPassagesView | SubjectEvolutionView | SubjectNoticeView;
