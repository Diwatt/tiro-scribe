import type { VoiceRegisterDistribution } from '../../Reading/Value/VoiceRegisterDistribution';

/**
 * SessionContext - the encounter's factual session context, never compared with
 * the habit: its duration, today's speaking share and its observable registers.
 */
export class SessionContext {
    public constructor(
        public readonly durationMinutes: number,
        public readonly talkTimePercent: number | null,
        public readonly voiceRegistries: VoiceRegisterDistribution | null,
    ) {}
}
