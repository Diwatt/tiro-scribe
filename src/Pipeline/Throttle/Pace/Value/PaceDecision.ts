import type { GrantedPace } from './GrantedPace';
import type { RefusedPace } from './RefusedPace';
import type { WaitingPace } from './WaitingPace';

/** The pace policy's single decision: narrow it on `verdict`, never on the reason. */
export type PaceDecision = GrantedPace | WaitingPace | RefusedPace;
