/** Why a turn enters the LLM arbitration: no speaker label at all, a measured
 * majority that does not dominate the turn, or a speaker confidence under the
 * diarization's own net-margin gate. */
export enum LlmArbitrationMotive {
    GrayBand = 'gray-band',
    MixedVoices = 'mixed-voices',
    Unattributed = 'unattributed',
}
