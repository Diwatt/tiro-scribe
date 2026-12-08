import type { RecordedAudioInspection } from './Value/RecordedAudioInspection';

/**
 * RecordedAudioInspector - what one encrypted recording carries without a
 * full pipeline pass: its real duration and how its stream ended (Interrupted
 * when the flagged terminator is missing, null when it ends clean).
 */
export interface RecordedAudioInspector {
    inspect(encryptedPath: string): Promise<RecordedAudioInspection>;
}
