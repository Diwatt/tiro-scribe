import type { RecoveryStatus } from '@/Entity';

/**
 * RecordedAudioInspection - what one encrypted recording discloses without a
 * full pipeline pass: its real duration and how its stream ended (Interrupted
 * when the flagged terminator is missing, null when it ends clean).
 */
export class RecordedAudioInspection {
    public constructor(
        public readonly durationMs: number,
        public readonly recovery: RecoveryStatus | null,
    ) {}
}
