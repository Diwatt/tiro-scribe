/**
 * VaultLifecycle – Owns the vault files' lifecycle on disk: classifies what
 * lies there (coherent vault, one of the two orphans, nothing), creates the
 * fresh vault, wipes an orphaned one (cf. docs/AUTH_GATED_BOOT.md).
 */

import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { ENTITY_CLASSES } from '@/Entity';
import { VaultAlreadyPresentException } from '@/Exception';
import { BiometricKeyVault, Cryptography, DatabaseKeyfileStore, MasterKeyVault } from '@/Security';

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

export class VaultLifecycle {
    public constructor(
        private readonly keyfile: DatabaseKeyfileStore,
        private readonly appConfig: AppConfig,
        private readonly logger: AppLogger,
        private readonly biometricKeyVault: BiometricKeyVault,
        private readonly masterKeyVault: MasterKeyVault,
    ) {}

    /** Reads the vault file state from disk: the keyfile and the database
        file must coexist for the vault to be usable — either alone is an
        orphan, neither means an empty disk. */
    public async getFileState(): Promise<VaultFileState> {
        const hasKeyfile = await this.keyfile.exists();
        const hasDatabase = await SqlCipherConnection.exists(this.appConfig.databaseName);
        if (hasKeyfile !== hasDatabase) {
            const state = hasDatabase ? VaultFileState.SetupInterrupted : VaultFileState.KeyfileOrphan;
            this.logger.debug('[VaultLifecycle] orphaned vault files detected', { state, hasKeyfile, hasDatabase });

            return state;
        }

        return hasKeyfile ? VaultFileState.Present : VaultFileState.Absent;
    }

    /** First install: creates the vault — a RAM-held dbKey and a freshly opened
     * database. The keyfile itself is written atomically at onboarding finalize,
     * before any vault data is persisted — a kill before that point leaves an
     * orphan, handled by the recovery route on the next boot. The caller runs
     * the startup session resolution right after. Refuses to run over existing
     * vault files: a wipe is an explicit user action first
     * (OrphanVaultResetState.resetVault, after user confirmation). */
    public async createVault(): Promise<void> {
        await this.refuseExistingVaultFiles();
        const dbKey = Container.get(Cryptography).randomKey(32);
        await Database.initialize({ entities: ENTITY_CLASSES, dbKey });
    }

    /** Recovery: removes the database files, the SecureStore entries and the
     * keyfile leftovers so the next vault creation starts truly from zero. */
    public async resetVaultFiles(): Promise<void> {
        await this.purgeSecureStoreEntries();
        await SqlCipherConnection.deleteDatabaseFiles(this.appConfig.databaseName);
        await this.keyfile.delete();
    }

    /** Deletes the SecureStore entries pointed at by the keyfile. Best effort only. */
    private async purgeSecureStoreEntries(): Promise<void> {
        try {
            if (!(await this.keyfile.exists())) {
                return;
            }
            const content = await this.keyfile.read();
            const biometryAlias = content.slots.biometry?.alias;
            if (biometryAlias !== undefined) {
                await this.biometricKeyVault.delete(biometryAlias);
            }
            const therapistUuid = VaultLifecycle.getTherapistUuidOf(content.slots.password.salt);
            if (therapistUuid !== null) {
                await this.masterKeyVault.delete(therapistUuid);
            }
        } catch (error: unknown) {
            this.logger.warn('[VaultLifecycle] secure store purge skipped', {
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }

    /** The therapist uuid embedded in a password slot salt (`scribe_dbkey_password_<uuid>`), if any. */
    private static getTherapistUuidOf(salt: string): string | null {
        const prefix = 'scribe_dbkey_password_';

        return salt.startsWith(prefix) && salt.length > prefix.length ? salt.slice(prefix.length) : null;
    }

    /** Defense in depth: a vault already on disk (keyfile or database) may hold
        the only copy of the session data and is never silently replaced. */
    private async refuseExistingVaultFiles(): Promise<void> {
        const hasKeyfile = await this.keyfile.exists();
        const hasDatabase = await SqlCipherConnection.exists(this.appConfig.databaseName);
        if (hasKeyfile || hasDatabase) {
            this.logger.error('[VaultLifecycle] refused to create a vault over existing files', {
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
    VaultLifecycle,
    () =>
        new VaultLifecycle(
            Container.get(DatabaseKeyfileStore),
            Container.get(AppConfig),
            Container.get(AppLogger),
            Container.get(BiometricKeyVault),
            Container.get(MasterKeyVault),
        ),
);
