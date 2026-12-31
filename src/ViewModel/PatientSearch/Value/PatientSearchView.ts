import type { AskView } from './AskView';
import type { EvolutionView } from './EvolutionView';
import type { NoticeView } from './NoticeView';
import type { PassagesView } from './PassagesView';

/** The screen model currently shown by the subject search route. */
export type PatientSearchView = AskView | PassagesView | EvolutionView | NoticeView;
