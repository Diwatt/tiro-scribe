import { File } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, QueueItem } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { StepGraph } from '../Orchestration/StepGraph';

/**
 * EncryptedAudioPresence - checks the real disk for the encrypted audio files
 * of an encounter, and decides when that audio counts as destroyed: every
 * audio step consumed and no file left. An unreadable file counts as present:
 * the screen never shows a destroyed check it could not verify.
 */
export class EncryptedAudioPresence {
    public static readonly FILE_SCHEME = 'file://';

    public constructor(
        private readonly logger: AppLogger,
        private readonly stepGraph: StepGraph,
    ) {}

    public hasAudioOnDisk(encounter: Encounter): boolean {
        for (const encryptedPath of encounter.getEncryptedAudioPaths()) {
            try {
                if (new File(EncryptedAudioPresence.toFileUri(encryptedPath)).exists) {
                    return true;
                }
            } catch (error: unknown) {
                const message = ErrorMessage.describe(error);
                this.logger.warn('[EncryptedAudioPresence] audio presence unreadable', { message });

                return true;
            }
        }

        return false;
    }

    /** Whether every encrypted audio file of the encounter is present and readable:
     * a replay that reads the recording needs them all; an unreadable probe answers false. */
    public hasReadableAudio(encounter: Encounter): boolean {
        const encryptedPaths = encounter.getEncryptedAudioPaths();
        if (encryptedPaths.length === 0) {
            return false;
        }
        for (const encryptedPath of encryptedPaths) {
            if (!this.isReadable(encryptedPath)) {
                return false;
            }
        }

        return true;
    }

    /** Audio destroyed: every audio step consumed and no encrypted file left on disk. */
    public isAudioDestroyed(encounter: Encounter, queueItems: readonly QueueItem[]): boolean {
        return this.stepGraph.isAudioConsumed(queueItems) && !this.hasAudioOnDisk(encounter);
    }

    private static toFileUri(path: string): string {
        return path.startsWith(EncryptedAudioPresence.FILE_SCHEME)
            ? path
            : `${EncryptedAudioPresence.FILE_SCHEME}${path}`;
    }

    private isReadable(encryptedPath: string): boolean {
        try {
            return new File(EncryptedAudioPresence.toFileUri(encryptedPath)).exists;
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.warn('[EncryptedAudioPresence] audio presence unreadable', { message });

            return false;
        }
    }
}

Container.register(
    EncryptedAudioPresence,
    () => new EncryptedAudioPresence(Container.get(AppLogger), Container.get(StepGraph)),
);
