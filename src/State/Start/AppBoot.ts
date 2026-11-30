/**
 * AppBoot – Runs the app boot sequence and returns the route to replace to:
 * dev-requested database reset, device compatibility, then the auth-gated
 * vault route (cf. docs/AUTH_GATED_BOOT.md). Returns null when a fresh vault
 * was created: the AppStartup state takes the routing over.
 */

import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DeviceCompatibilityGate } from '@/Security/DeviceCompatibilityGate';
import { VaultBootRoute, VaultGate } from './VaultGate';
import { VaultRecoveryState } from './VaultRecoveryState';

export enum AppBootDestination {
    Incompatible = '/incompatible',
    Unlock = '/unlock',
    Recovery = '/recovery',
}

export class AppBoot {
    public constructor(
        private readonly appConfig: AppConfig,
        private readonly deviceGate: DeviceCompatibilityGate,
        private readonly vaultGate: VaultGate,
        private readonly recoveryState: VaultRecoveryState,
        private readonly logger: AppLogger,
    ) {}

    public async start(): Promise<AppBootDestination | null> {
        await AppBoot.resetDatabaseIfDevRequested(this.appConfig);

        if (!this.deviceGate.isCompatible()) {
            return AppBootDestination.Incompatible;
        }

        try {
            const destination = await this.resolveVaultDestination();
            if (destination != null) {
                // the recovery screen names which orphan the reset stands in
                if (destination === AppBootDestination.Recovery) {
                    this.recoveryState.markOrphanState(this.vaultGate.getOrphanState());
                }
                return destination;
            }

            await this.vaultGate.createVault();

            return null;
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[Gate] boot failed', { message });
            this.recoveryState.markBootAsFailed(message);

            return AppBootDestination.Recovery;
        }
    }

    /** Maps the vault state on disk to a screen destination; null on first install. */
    private async resolveVaultDestination(): Promise<AppBootDestination | null> {
        const route = await this.vaultGate.getBootRoute();
        if (route === VaultBootRoute.Recovery) {
            return AppBootDestination.Recovery;
        }
        if (route === VaultBootRoute.Unlock) {
            return AppBootDestination.Unlock;
        }

        return null;
    }

    private static async resetDatabaseIfDevRequested(appConfig: AppConfig): Promise<void> {
        if (!appConfig.isDev || !appConfig.shouldClearDbOnLaunch) {
            return;
        }

        try {
            await Database.reset();
        } catch {
            // dev-only convenience: a failed reset must not block the boot
        }
    }
}

Container.register(
    AppBoot,
    () =>
        new AppBoot(
            Container.get(AppConfig),
            Container.get(DeviceCompatibilityGate),
            Container.get(VaultGate),
            Container.get(VaultRecoveryState),
            Container.get(AppLogger),
        ),
);
