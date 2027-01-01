import type { AnswerView } from './AnswerView';
import type { LaunchView } from './LaunchView';
import type { ProgressView } from './ProgressView';
import type { UnavailableView } from './UnavailableView';

export type SynthesisView = AnswerView | LaunchView | ProgressView | UnavailableView;
