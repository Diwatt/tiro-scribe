import type { AnswerView } from './AnswerView';
import type { LaunchView } from './LaunchView';
import type { ProgressView } from './ProgressView';
import type { UnavailableView } from './UnavailableView';

export type StageView = AnswerView | LaunchView | ProgressView | UnavailableView;
