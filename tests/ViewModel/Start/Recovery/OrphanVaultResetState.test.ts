import { AppRouter } from '@/Core/AppRouter';
import { AppLogger } from '@/Core/AppLogger';
import { Routes } from '@/Navigation';
import { Localization } from '@/Localization';
import { AppStartup, StartupState } from '@/ViewModel/Start/AppStartup';
import { VaultFileState, VaultLifecycle } from '@/ViewModel/Start/VaultLifecycle';
import { OrphanVaultResetState } from '@/ViewModel/Start/Recovery/OrphanVaultResetState';
import { VaultRecoveryPresenter } from '@/ViewModel/Start/Recovery/VaultRecoveryPresenter';
import { VaultRecoveryCause } from '@/ViewModel/Start/Recovery/Value/VaultRecoveryCause';

jest.mock('@legendapp/state', () => jest.requireActual('../../../stubs/LegendAppStateStub'));

describe(OrphanVaultResetState, () => {
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const localization = new Localization();
    const presenter = new VaultRecoveryPresenter(localization);
    const mockVaultLifecycle = {
        resetVaultFiles: jest.fn(),
        createVault: jest.fn(),
    } as unknown as VaultLifecycle;
    const mockOrchestrator = {
        run: jest.fn(),
        start: jest.fn(async (): Promise<void> => {}),
        stateObservable: { get: jest.fn(() => StartupState.Onboarding) },
    } as unknown as AppStartup;
    const mockRouter = { replace: jest.fn() } as unknown as AppRouter;

    const create = (): OrphanVaultResetState =>
        new OrphanVaultResetState(mockLogger, mockVaultLifecycle, () => mockOrchestrator, mockRouter, presenter);

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('deletes the orphaned vault, creates a fresh one and routes to onboarding', async () => {
        const recovery = create();

        await recovery.resetVault();

        expect(mockVaultLifecycle.resetVaultFiles).toHaveBeenCalledTimes(1);
        expect(mockVaultLifecycle.createVault).toHaveBeenCalledTimes(1);
        expect(mockOrchestrator.run).toHaveBeenCalledTimes(1);
        expect(mockRouter.replace).toHaveBeenCalledWith(Routes.ONBOARDING);
        expect(recovery.error$.get()).toBeUndefined();
    });

    it('routes to main when the fresh vault is already ready', async () => {
        (mockOrchestrator as { stateObservable: unknown }).stateObservable = {
            get: jest.fn(() => StartupState.Ready),
        };
        const recovery = create();

        await recovery.resetVault();

        expect(mockRouter.replace).toHaveBeenCalledWith(Routes.HOME);
    });

    it('keeps the screen mounted with the reset error when the reset fails', async () => {
        mockVaultLifecycle.resetVaultFiles = jest.fn().mockRejectedValue(new Error('disk full'));
        const recovery = create();

        await recovery.resetVault();

        expect(recovery.error$.get()).toBe(localization.getLL().vaultRecovery.errorReset());
        expect(mockOrchestrator.run).not.toHaveBeenCalled();
        expect(mockRouter.replace).not.toHaveBeenCalled();
    });

    it('marks a boot or unlock failure as a vault that will not open, the detail staying in the logs', () => {
        const recovery = create();
        recovery.markBootAsFailed('Database key does not match');

        expect(recovery.cause$.get()).toBe(VaultRecoveryCause.WontOpen);
        expect(mockLogger.warn).toHaveBeenCalledWith('[OrphanVaultResetState] vault failed to open', {
            detail: 'Database key does not match',
        });
    });

    it('marks a classified setup-interrupted orphan as an interrupted setup', () => {
        const recovery = create();
        recovery.markOrphanState(VaultFileState.SetupInterrupted);

        expect(recovery.cause$.get()).toBe(VaultRecoveryCause.InterruptedSetup);
        expect(mockLogger.debug).toHaveBeenCalledWith('[OrphanVaultResetState] orphan state classified', {
            orphan: VaultFileState.SetupInterrupted,
            detail: 'setup interrupted: the database exists without its keyfile',
        });
    });

    it('marks a classified keyfile orphan as an interrupted setup', () => {
        const recovery = create();
        recovery.markOrphanState(VaultFileState.KeyfileOrphan);

        expect(recovery.cause$.get()).toBe(VaultRecoveryCause.InterruptedSetup);
    });

    it('clears the cause on reset', () => {
        const recovery = create();
        recovery.markBootAsFailed('boom');

        recovery.reset();

        expect(recovery.cause$.get()).toBeNull();
    });

    it('retries the boot and routes to the unlock screen once the vault is healthy again', async () => {
        (mockOrchestrator as { stateObservable: unknown }).stateObservable = {
            get: jest.fn(() => StartupState.Unlock),
        };
        const recovery = create();

        await recovery.retry();

        expect((mockOrchestrator as unknown as { start: jest.Mock }).start).toHaveBeenCalledTimes(1);
        expect(mockRouter.replace).toHaveBeenCalledWith(Routes.UNLOCK);
    });

    it('arms the destructive confirmation when the reset is proposed', () => {
        const recovery = create();

        recovery.proposeReset();

        expect(recovery.isAwaitingResetConfirmation$.get()).toBe(true);
    });

    it('opens the vault-wont-open confirmation when the kit is missing', () => {
        const recovery = create();

        recovery.proposeResetFromMissingKit();

        expect(recovery.cause$.get()).toBe(VaultRecoveryCause.WontOpen);
        expect(recovery.isAwaitingResetConfirmation$.get()).toBe(true);
        expect(mockLogger.debug).toHaveBeenCalledWith('[OrphanVaultResetState] reset proposed from the missing kit');
    });

    it('disarms the destructive confirmation when the reset is cancelled', () => {
        const recovery = create();
        recovery.proposeReset();

        recovery.cancelReset();

        expect(recovery.isAwaitingResetConfirmation$.get()).toBe(false);
    });

    it('stays on the recovery screen when the retried boot still fails', async () => {
        (mockOrchestrator as { stateObservable: unknown }).stateObservable = {
            get: jest.fn(() => StartupState.Recovery),
        };
        const recovery = create();

        await recovery.retry();

        expect(mockRouter.replace).not.toHaveBeenCalled();
    });

    describe('view', () => {
        it('defaults the cause to an interrupted setup, then follows the armed confirmation and the failure', async () => {
            mockVaultLifecycle.resetVaultFiles = jest.fn().mockRejectedValue(new Error('disk full'));
            const recovery = create();

            const initial = recovery.view$.get();
            expect(initial.cause).toBe(VaultRecoveryCause.InterruptedSetup);
            expect(initial.isAwaitingConfirmation).toBe(false);
            expect(initial.error).toBeNull();

            recovery.proposeReset();
            await recovery.resetVault();
            const failed = recovery.view$.get();
            expect(failed.isAwaitingConfirmation).toBe(false);
            expect(failed.error).toBe(localization.getLL().vaultRecovery.errorReset());
        });

        it('publishes the vault-wont-open cause once the boot or unlock failed', () => {
            const recovery = create();

            recovery.markBootAsFailed('boom');

            expect(recovery.view$.get().cause).toBe(VaultRecoveryCause.WontOpen);
        });
    });
});
