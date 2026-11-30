import { AppRouter } from '@/Core/AppRouter';
import { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import { AppStartup, StartupState } from '@/State/AppStartup';
import { VaultGate, VaultOrphanState } from '@/State/Start/VaultGate';
import { VaultRecoveryState } from '@/State/Start/VaultRecoveryState';

jest.mock('@legendapp/state', () => jest.requireActual('../../stubs/LegendAppStateStub'));

describe(VaultRecoveryState, () => {
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const mockLocalization = {
        getLL: jest.fn(() => ({
            vaultRecovery: {
                errorReset: () => 'reset failed',
            },
        })),
    } as unknown as Localization;
    const mockVaultGate = {
        resetVaultFiles: jest.fn(),
        createVault: jest.fn(),
    } as unknown as VaultGate;
    const mockOrchestrator = {
        run: jest.fn(),
        stateObservable: { get: jest.fn(() => StartupState.Onboarding) },
    } as unknown as AppStartup;
    const mockRouter = { replace: jest.fn() } as unknown as AppRouter;

    const create = (): VaultRecoveryState =>
        new VaultRecoveryState(mockLogger, mockVaultGate, mockOrchestrator, mockRouter, mockLocalization);

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('deletes the orphaned vault, creates a fresh one and routes to onboarding', async () => {
        const recovery = create();

        await recovery.resetVault();

        expect(mockVaultGate.resetVaultFiles).toHaveBeenCalledTimes(1);
        expect(mockVaultGate.createVault).toHaveBeenCalledTimes(1);
        expect(mockRouter.replace).toHaveBeenCalledWith('/onboarding');
        expect(recovery.error.get()).toBeUndefined();
    });

    it('routes to main when the fresh vault is already ready', async () => {
        (mockOrchestrator as { stateObservable: unknown }).stateObservable = {
            get: jest.fn(() => StartupState.Ready),
        };
        const recovery = create();

        await recovery.resetVault();

        expect(mockRouter.replace).toHaveBeenCalledWith('/main');
    });

    it('keeps the screen mounted with the reset error when the reset fails', async () => {
        mockVaultGate.resetVaultFiles = jest.fn().mockRejectedValue(new Error('disk full'));
        const recovery = create();

        await recovery.resetVault();

        expect(recovery.error.get()).toBe('reset failed');
        expect(mockRouter.replace).not.toHaveBeenCalled();
    });

    it('carries the boot failure detail for the screen', () => {
        const recovery = create();
        recovery.markBootAsFailed('Database key does not match');

        expect(recovery.detail.get()).toBe('Database key does not match');
    });

    it('surfaces the classified setup-interrupted orphan on the detail', () => {
        const recovery = create();
        recovery.markOrphanState(VaultOrphanState.SetupInterrupted);

        expect(recovery.detail.get()).toBe('setup interrupted: the database exists without its keyfile');
        expect(mockLogger.debug).toHaveBeenCalled();
    });

    it('surfaces the classified keyfile orphan on the detail', () => {
        const recovery = create();
        recovery.markOrphanState(VaultOrphanState.KeyfileOrphan);

        expect(recovery.detail.get()).toBe('keyfile orphan: the keyfile exists without its database');
    });

    it('keeps the detail untouched when no orphan was classified', () => {
        const recovery = create();
        recovery.markOrphanState(null);

        expect(recovery.detail.get()).toBe('');
        expect(mockLogger.debug).not.toHaveBeenCalled();
    });

    it('clears the detail on reset', () => {
        const recovery = create();
        recovery.markBootAsFailed('boom');

        recovery.reset();

        expect(recovery.detail.get()).toBe('');
    });
});
