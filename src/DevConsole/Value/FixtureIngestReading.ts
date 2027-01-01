import type { AudioEncryptionResult } from '../../Scenario/Value/AudioEncryptionResult';
import type { ConsoleNotification } from './ConsoleNotification';
import type { ScannedAudioFile } from './ScannedAudioFile';
import type { SeededEncounter } from './SeededEncounter';

/** Observable state of {@link FixtureIngestState}. */
export class FixtureIngestReading {
    public constructor(
        public readonly sourceDirectory: string = '',
        public readonly files: readonly ScannedAudioFile[] = [],
        public readonly isLoading: boolean = false,
        public readonly lastEncryption: AudioEncryptionResult | null = null,
        public readonly lastSeededEncounter: SeededEncounter | null = null,
        public readonly error: string | null = null,
        public readonly notification: ConsoleNotification | null = null,
    ) {}
}
