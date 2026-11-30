/**
 * VaultGate – Returns the boot route from what is on disk (keyfile vs database
 * file) and owns the fresh-vault creation. A database without its keyfile
 * (setup killed mid-onboarding) or a keyfile without its database is an
 * orphan: it routes to the explicit recovery screen instead of failing the
 * boot on a wrong random key (cf. docs/AUTH_GATED_BOOT.md).
 */

import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { ENTITY_CLASSES } from '@/Entity';
import { VaultAlreadyPresentException } from '@/Exception';
import { Cryptography, DatabaseKeyfile } from '@/Security';
import { AppStartup } from '@/State/AppStartup';

export enum VaultBootRoute {
    /** Keyfile and database present: normal auth-gated unlock. */
    Unlock = 'unlock',
    /** Nothing on disk: first install, a vault is created with a RAM-held key. */
    FirstInstall = 'first_install',
    /** Keyfile and database disagree: explicit recovery screen. */
    Recovery = 'recovery',
}

/** The two shapes an orphaned vault takes at boot: classified so the reset
 * journey (log and recovery screen) names which one it stands in. */
export enum VaultOrphanState {
    /** Database without its keyfile: onboarding was killed before finalize. */
    SetupInterrupted = 'setup_interrupted',
    /** Keyfile without its database. */
    KeyfileOrphan = 'keyfile_orphan',
}

export class VaultGate {
    private orphanState: VaultOrphanState | null = null;

    public constructor(
        private readonly keyfile: DatabaseKeyfile,
        private readonly appConfig: AppConfig,
        private readonly appStartup: AppStartup,
        private readonly logger: AppLogger,
    ) {}

    public async getBootRoute(): Promise<VaultBootRoute> {
        const hasKeyfile = await this.keyfile.exists();
        const hasDatabase = await SqlCipherConnection.exists(this.appConfig.databaseName);
        if (hasKeyfile !== hasDatabase) {
            this.orphanState = hasDatabase ? VaultOrphanState.SetupInterrupted : VaultOrphanState.KeyfileOrphan;
            this.logger.debug('[VaultGate] orphaned vault state detected', {
                orphan: this.orphanState,
                hasKeyfile,
                hasDatabase,
            });

            return VaultBootRoute.Recovery;
        }
        this.orphanState = null;

        return hasKeyfile ? VaultBootRoute.Unlock : VaultBootRoute.FirstInstall;
    }

    /** The classified orphan of the last getBootRoute(), null on a coherent vault. */
    public getOrphanState(): VaultOrphanState | null {
        return this.orphanState;
    }

    /** First install: creates the vault — a RAM-held dbKey and a freshly opened
     * database. The keyfile itself is written atomically at onboarding finalize,
     * before any vault data is persisted — a kill before that point leaves an
     * orphan, handled by the recovery route on the next boot. Refuses to run
     * over existing vault files: a wipe is an explicit user action first
     * (VaultRecoveryState.resetVaultFiles, after user confirmation). */
    public async createVault(): Promise<void> {
        await this.refuseExistingVaultFiles();
        const dbKey = Container.get(Cryptography).randomKey(32);
        await Database.initialize({ entities: ENTITY_CLASSES, dbKey });
        await this.appStartup.run();
    }

    /** Recovery: removes the orphaned database (with WAL/SHM sidecars) and any
     * keyfile leftovers so the next vault creation starts truly from zero. */
    public async resetVaultFiles(): Promise<void> {
        await SqlCipherConnection.deleteDatabaseFiles(this.appConfig.databaseName);
        await this.keyfile.delete();
    }

    /** Defense in depth: a vault already on disk (keyfile or database) may hold
        the only copy of the session data and is never silently replaced. */
    private async refuseExistingVaultFiles(): Promise<void> {
        const hasKeyfile = await this.keyfile.exists();
        const hasDatabase = await SqlCipherConnection.exists(this.appConfig.databaseName);
        if (hasKeyfile || hasDatabase) {
            this.logger.error('[VaultGate] refused to create a vault over existing files', { hasKeyfile, hasDatabase });
            throw new VaultAlreadyPresentException(
                'A vault already exists on disk; wipe it explicitly (recovery reset) before creating a fresh one.',
                { hasKeyfile, hasDatabase },
            );
        }
    }
}

Container.register(
    VaultGate,
    () =>
        new VaultGate(
            Container.get(DatabaseKeyfile),
            Container.get(AppConfig),
            Container.get(AppStartup),
            Container.get(AppLogger),
        ),
);
