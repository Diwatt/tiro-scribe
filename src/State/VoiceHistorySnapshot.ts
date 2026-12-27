import type { VoiceHistoryView } from '@/Screen/Display';

/** Dataclass holding the observable snapshot of {@link VoiceHistoryState}. */
export class VoiceHistorySnapshot {
    public constructor(
        public readonly view: VoiceHistoryView | null = null,
        public readonly isLoading = false,
        public readonly error: string | null = null,
    ) {}

    public static createFailed(error: string): VoiceHistorySnapshot {
        return new VoiceHistorySnapshot(null, false, error);
    }

    public static createLoading(): VoiceHistorySnapshot {
        return new VoiceHistorySnapshot(null, true, null);
    }
}
