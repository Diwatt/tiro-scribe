import { Platform } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';

/**
 * VaultBackupExclusion - keeps the vault out of the device backups: the folder
 * holding the encrypted database and its keyfile is excluded from iCloud on
 * iOS, keyfile included. Android opts out of backup in its manifest already.
 */
export class VaultBackupExclusion {
    /** The folder holding the database and its keyfile, under Documents. */
    public static readonly DIRECTORY_NAME = 'SQLite';

    public constructor(private readonly logger: AppLogger) {}

    /** Best effort: a refused exclusion never stops the vault from opening. */
    public async excludeVaultFiles(): Promise<void> {
        if (Platform.OS !== 'ios') {
            return;
        }
        try {
            await ReactNativeBlobUtil.ios.excludeFromBackupKey(this.getVaultDirectory());
        } catch (error: unknown) {
            this.logger.warn('[VaultBackupExclusion] iCloud backup exclusion failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    private getVaultDirectory(): string {
        return `${ReactNativeBlobUtil.fs.dirs.DocumentDir}/${VaultBackupExclusion.DIRECTORY_NAME}`;
    }
}

Container.register(VaultBackupExclusion, () => new VaultBackupExclusion(Container.get(AppLogger)));
