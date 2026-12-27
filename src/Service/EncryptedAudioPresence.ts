import { File } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';

/**
 * EncryptedAudioPresence - checks the real disk for the encrypted audio files
 * of an encounter. An unreadable file counts as present: the screen never shows
 * a destroyed check it could not verify.
 */
export class EncryptedAudioPresence {
    public static readonly FILE_SCHEME = 'file://';

    public constructor(private readonly logger: AppLogger) {}

    public hasAudioOnDisk(encounter: Encounter): boolean {
        for (const encryptedPath of encounter.getEncryptedAudioPaths()) {
            try {
                if (new File(EncryptedAudioPresence.toFileUri(encryptedPath)).exists) {
                    return true;
                }
            } catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error);
                this.logger.warn('[EncryptedAudioPresence] audio presence unreadable', { message });

                return true;
            }
        }

        return false;
    }

    private static toFileUri(path: string): string {
        return path.startsWith(EncryptedAudioPresence.FILE_SCHEME)
            ? path
            : `${EncryptedAudioPresence.FILE_SCHEME}${path}`;
    }
}

Container.register(EncryptedAudioPresence, () => new EncryptedAudioPresence(Container.get(AppLogger)));
