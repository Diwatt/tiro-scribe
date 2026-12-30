import type { MeasuredVoice } from './MeasuredVoice';
import type { UnmeasuredVoice } from './UnmeasuredVoice';

/** The encounter's voice report, whole or absent; narrowed on `verdict`. */
export type EncounterVoice = MeasuredVoice | UnmeasuredVoice;
