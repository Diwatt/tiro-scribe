import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { ENTITY_CLASSES } from '@/Entity';
import { ErrorMessage, VaultAlreadyPresentException } from '@/Exception';
import { BiometricKeyVault, Cryptography, DatabaseKeyfileStore, VaultBackupExclusion } from '@/Security';

/** What the vault files look like on disk at classification time. */
export enum VaultFileState {
    /** Keyfile and database present and coherent: the vault awaits its unlock. */
    Present = 'present',
    /** Nothing on disk: first install territory. */
    Absent = 'absent',
    /** Database without its keyfile: onboarding was killed before finalize. */
    SetupInterrupted = 'setup_interrupted',
    /** Keyfile without its database. */
    KeyfileOrphan = 'keyfile_orphan',
}

/**
 * VaultFileStore – Owns the vault files' lifecycle on disk: classifies what
 * lies there (coherent vault, one of the two orphans, nothing), creates the
 * fresh vault, wipes an orphaned one (cf. docs/AUTH_GATED_BOOT.md).
 */
export class VaultFileStore {
    public constructor(
        private readonly keyfile: DatabaseKeyfileStore,
        private readonly appConfig: AppConfig,
        private readonly logger: AppLogger,
        private readonly biometricKeyVault: BiometricKeyVault,
        private readonly backupExclusion: VaultBackupExclusion,
    ) {}

    /** First install: a RAM-held key and a fresh database; refuses to run over existing vault files. */
    public async createVault(): Promise<void> {
        await this.refuseExistingVaultFiles();
        const dbKey = Container.get(Cryptography).randomKey(32);
        await Database.initialize({ entities: ENTITY_CLASSES, dbKey });
        await this.backupExclusion.excludeVaultFiles();
    }

    /** Keeps the vault out of the device backups: the database and its keyfile
     * share one folder, excluded from iCloud on iOS (best effort, never blocking). */
    public async excludeVaultFiles(): Promise<void> {
        await this.backupExclusion.excludeVaultFiles();
    }

    /** Reads the vault file state from disk: the keyfile and the database
        file must coexist for the vault to be usable — either alone is an
        orphan, neither means an empty disk. */
    public async getFileState(): Promise<VaultFileState> {
        const hasKeyfile = await this.keyfile.exists();
        const hasDatabase = await SqlCipherConnection.exists(this.appConfig.databaseName);
        if (hasKeyfile !== hasDatabase) {
            const state = hasDatabase ? VaultFileState.SetupInterrupted : VaultFileState.KeyfileOrphan;
            this.logger.debug('[VaultFileStore] orphaned vault files detected', { state, hasKeyfile, hasDatabase });

            return state;
        }

        return hasKeyfile ? VaultFileState.Present : VaultFileState.Absent;
    }

    /** Recovery: removes the database files, the biometric key and the
     * keyfile leftovers so the next vault creation starts truly from zero. */
    public async resetVaultFiles(): Promise<void> {
        await this.deleteBiometricKey();
        await SqlCipherConnection.deleteDatabaseFiles(this.appConfig.databaseName);
        await this.keyfile.delete();
    }

    /** Deletes the biometric slot key pointed at by the keyfile. Best effort only. */
    private async deleteBiometricKey(): Promise<void> {
        try {
            if (!(await this.keyfile.exists())) {
                return;
            }
            const content = await this.keyfile.read();
            const biometryAlias = content.slots.biometry?.alias;
            if (biometryAlias !== undefined) {
                await this.biometricKeyVault.delete(biometryAlias);
            }
        } catch (error: unknown) {
            this.logger.warn('[VaultFileStore] biometric key delete skipped', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    /** Defense in depth: a vault already on disk (keyfile or database) may hold
        the only copy of the session data and is never silently replaced. */
    private async refuseExistingVaultFiles(): Promise<void> {
        const hasKeyfile = await this.keyfile.exists();
        const hasDatabase = await SqlCipherConnection.exists(this.appConfig.databaseName);
        if (hasKeyfile || hasDatabase) {
            this.logger.error('[VaultFileStore] refused to create a vault over existing files', {
                hasKeyfile,
                hasDatabase,
            });
            throw new VaultAlreadyPresentException(
                'A vault already exists on disk; wipe it explicitly (recovery reset) before creating a fresh one.',
                { hasKeyfile, hasDatabase },
            );
        }
    }
}

Container.register(
    VaultFileStore,
    () =>
        new VaultFileStore(
            Container.get(DatabaseKeyfileStore),
            Container.get(AppConfig),
            Container.get(AppLogger),
            Container.get(BiometricKeyVault),
            Container.get(VaultBackupExclusion),
        ),
);
