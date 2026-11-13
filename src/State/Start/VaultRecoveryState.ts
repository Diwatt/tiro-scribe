/**
 * VaultRecoveryState – Explicit recovery path for an orphaned vault (database
 * without keyfile or the reverse, e.g. setup killed mid-onboarding): deletes
 * the orphaned files, re-creates a fresh vault and routes to onboarding.
 * Replaces what used to be an uncaught boot exception (cf.
 * docs/AUTH_GATED_BOOT.md).
 */

import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { AbstractState } from '@/State/Onboarding/AbstractState';
import { StartupOrchestrator, StartupState } from '@/State/StartupOrchestrator';
import { VaultGate } from './VaultGate';

export class VaultRecoveryState extends AbstractState {
    /** Raw failure detail carried from the gate (empty for the plain orphan case). */
    public readonly detail = observable<string>('');

    public constructor(
        logger: AppLogger,
        private readonly vaultGate: VaultGate,
        private readonly startupOrchestrator: StartupOrchestrator,
        private readonly router: AppRouter,
        private readonly localization: Localization,
    ) {
        super(logger);
    }

    public markBootAsFailed(detail: string): void {
        this.detail.set(detail);
    }

    public async resetVault(): Promise<void> {
        await this.runAsyncAction(async () => {
            this.error.set(undefined);
            const ll = this.localization.getLL();

            try {
                await this.vaultGate.resetVaultFiles();
                await this.vaultGate.createVault();
            } catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error);
                this.logger.error('[VaultRecoveryState] reset failed', { message });
                this.error.set(ll.vaultRecovery.errorReset());

                return;
            }

            const state = this.startupOrchestrator.stateObservable.get();
            // A fresh vault never holds a session, so this lands on /onboarding;
            // /main is only defensive (device rejected after the files were wiped).
            this.router.replace(state === StartupState.Onboarding ? '/onboarding' : '/main');
        });
    }

    public reset(): void {
        super.reset();
        this.detail.set('');
    }
}

Container.register(VaultRecoveryState, () => {
    const logger = Container.get(AppLogger);

    return new VaultRecoveryState(
        logger,
        Container.get(VaultGate),
        Container.get(StartupOrchestrator),
        Container.get(AppRouter),
        Container.get(Localization),
    );
});
