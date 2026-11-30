jest.mock('@/Database/Database', () => ({
    Database: {
        reset: jest.fn(),
    },
}));

import { Database } from '@/Database/Database';
import { AppBoot, AppBootDestination } from '@/State/Start/AppBoot';
import { VaultBootRoute, VaultOrphanState } from '@/State/Start/VaultGate';

type BootHarness = {
    boot: AppBoot;
    vaultGate: { getBootRoute: jest.Mock; getOrphanState: jest.Mock; createVault: jest.Mock };
    recoveryState: { markBootAsFailed: jest.Mock; markOrphanState: jest.Mock };
    logger: { error: jest.Mock };
};

describe('AppBoot', () => {
    const createBoot = (overrides?: {
        isCompatible?: boolean;
        isDev?: boolean;
        shouldClearDbOnLaunch?: boolean;
    }): BootHarness => {
        const vaultGate = {
            getBootRoute: jest.fn().mockResolvedValue(VaultBootRoute.Unlock),
            getOrphanState: jest.fn().mockReturnValue(null),
            createVault: jest.fn().mockResolvedValue(undefined),
        };
        const recoveryState = { markBootAsFailed: jest.fn(), markOrphanState: jest.fn() };
        const logger = { error: jest.fn() };
        const boot = new AppBoot(
            {
                isDev: overrides?.isDev ?? false,
                shouldClearDbOnLaunch: overrides?.shouldClearDbOnLaunch ?? false,
            } as never,
            { isCompatible: jest.fn(() => overrides?.isCompatible ?? true) } as never,
            vaultGate as never,
            recoveryState as never,
            logger as never,
        );

        return { boot, vaultGate, recoveryState, logger };
    };

    beforeEach(() => {
        jest.mocked(Database.reset).mockReset().mockResolvedValue(undefined);
    });

    describe('route resolution', () => {
        it('routes to incompatible when the device is rejected and never reads the vault', async () => {
            const harness = createBoot({ isCompatible: false });

            expect(await harness.boot.start()).toBe(AppBootDestination.Incompatible);
            expect(harness.vaultGate.getBootRoute).not.toHaveBeenCalled();
            expect(harness.vaultGate.createVault).not.toHaveBeenCalled();
        });

        it('routes to unlock when the vault is intact', async () => {
            const harness = createBoot();
            jest.mocked(harness.vaultGate.getBootRoute).mockResolvedValue(VaultBootRoute.Unlock);

            expect(await harness.boot.start()).toBe(AppBootDestination.Unlock);
            expect(harness.recoveryState.markOrphanState).not.toHaveBeenCalled();
            expect(harness.vaultGate.createVault).not.toHaveBeenCalled();
        });

        it('routes to recovery when the vault is orphaned and names the classified state', async () => {
            const harness = createBoot();
            jest.mocked(harness.vaultGate.getBootRoute).mockResolvedValue(VaultBootRoute.Recovery);
            harness.vaultGate.getOrphanState.mockReturnValue(VaultOrphanState.SetupInterrupted);

            expect(await harness.boot.start()).toBe(AppBootDestination.Recovery);
            expect(harness.recoveryState.markOrphanState).toHaveBeenCalledWith(VaultOrphanState.SetupInterrupted);
            expect(harness.vaultGate.createVault).not.toHaveBeenCalled();
        });

        it('creates a fresh vault and returns no destination on first install', async () => {
            const harness = createBoot();
            jest.mocked(harness.vaultGate.getBootRoute).mockResolvedValue(VaultBootRoute.FirstInstall);

            expect(await harness.boot.start()).toBeNull();
            expect(harness.vaultGate.createVault).toHaveBeenCalledTimes(1);
        });
    });

    describe('boot failure', () => {
        it('carries the failure detail to the recovery state and routes to recovery', async () => {
            const harness = createBoot();
            jest.mocked(harness.vaultGate.getBootRoute).mockRejectedValue(new Error('Database key does not match'));

            expect(await harness.boot.start()).toBe(AppBootDestination.Recovery);
            expect(harness.recoveryState.markBootAsFailed).toHaveBeenCalledWith('Database key does not match');
            expect(harness.logger.error).toHaveBeenCalledWith('[Gate] boot failed', { message: 'Database key does not match' });
        });
    });

    describe('dev-requested database reset', () => {
        it('resets the database when the dev flag is enabled', async () => {
            const harness = createBoot({ isDev: true, shouldClearDbOnLaunch: true });

            await harness.boot.start();

            expect(Database.reset).toHaveBeenCalledTimes(1);
        });

        it('never resets the database outside dev or without the flag', async () => {
            await createBoot({ isDev: true, shouldClearDbOnLaunch: false }).boot.start();
            await createBoot({ isDev: false, shouldClearDbOnLaunch: true }).boot.start();

            expect(Database.reset).not.toHaveBeenCalled();
        });

        it('continues the boot when the dev reset fails', async () => {
            jest.mocked(Database.reset).mockRejectedValue(new Error('locked'));
            const harness = createBoot({ isDev: true, shouldClearDbOnLaunch: true });

            expect(await harness.boot.start()).toBe(AppBootDestination.Unlock);
            expect(harness.recoveryState.markBootAsFailed).not.toHaveBeenCalled();
        });
    });
});
