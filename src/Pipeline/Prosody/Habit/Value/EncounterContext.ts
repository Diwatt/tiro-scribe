import type { PauseInterval } from '../../MergedTurn/Value/PauseInterval';
import type { VoiceRegisterDistribution } from '../../Reading/Value/VoiceRegisterDistribution';

/**
 * EncounterContext - the encounter's factual context, never compared with the
 * habit: its duration, today's speaking share, its observable registers and the
 * counted long pauses with their place in the encounter.
 */
export class EncounterContext {
    public constructor(
        public readonly durationMs: number,
        public readonly talkTimePercent: number | null,
        public readonly voiceRegisterDistribution: VoiceRegisterDistribution | null,
        public readonly longPauses: readonly PauseInterval[] = [],
    ) {}
}
