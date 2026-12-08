import type { SpeechStatement } from 'on-device-speech';
import type { TrackMode } from './TrackMode';

/**
 * Track - one native engine's output for the encounter: its identity,
 * the signal it can publish on this device, and the statements the live pass
 * persisted. The declaration order is the confidence priority: when two tracks
 * date the same word, the first one keeps it.
 */
export class Track {
    public constructor(
        public readonly sourceId: string,
        public readonly mode: TrackMode,
        public readonly statements: readonly SpeechStatement[],
    ) {}
}
