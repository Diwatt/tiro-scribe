import type { SpeechTurn } from '@/Entity/SpeechTurn';

/** Why a turn enters the LLM arbitration: no speaker label at all, a measured
 * majority that does not dominate the turn, or a speaker confidence under the
 * diarization's own net-margin gate. */
export enum LlmArbitrationMotive {
    GrayBand = 'gray-band',
    MixedVoices = 'mixed-voices',
    Unattributed = 'unattributed',
}

/**
 * LlmArbitrationCandidate - one turn the LLM arbitration must decide, with the motive
 * that selected it. The confidence components stay on the turn.
 */
export class LlmArbitrationCandidate {
    public constructor(
        public readonly motive: LlmArbitrationMotive,
        public readonly turn: SpeechTurn,
    ) {}
}
