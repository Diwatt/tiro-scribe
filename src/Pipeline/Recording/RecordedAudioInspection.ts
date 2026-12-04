import type { RecoveryStatus } from '@/Entity';

/**
 * RecordedAudioInspection - what one encrypted recording discloses without a
 * full pipeline pass: its real duration and how its stream ended (Interrupted
 * when the flagged terminator is missing, null when it ends clean). The
 * verdict costs one decrypted pass over the file - the boot recovery pays it
 * once per crash-cut session, never on the happy path.
 */
export class RecordedAudioInspection {
    public constructor(
        public readonly durationMs: number,
        public readonly recovery: RecoveryStatus | null,
    ) {}
}
