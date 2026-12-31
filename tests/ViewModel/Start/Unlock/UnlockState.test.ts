import { Database } from '@/Database/Database';
import { AppRouter } from '@/Core/AppRouter';
import { AppLogger } from '@/Core/AppLogger';
import { RoutePath } from '@/Navigation';
import { Localization } from '@/Localization';
import { BiometricKeyVault, DatabaseKeyCipher, DatabaseKeyfileStore } from '@/Security';
import type { BiometricKindReader } from '@/Service/BiometricKindReader';
import { BiometricKind } from '@/Service/Value/BiometricKind';
import { AppStartup, StartupState } from '@/ViewModel/Start/AppStartup';
import { VaultRecoveryState } from '@/ViewModel/Start/Recovery/VaultRecoveryState';
import { UnlockPresenter } from '@/ViewModel/Start/Unlock/UnlockPresenter';
import { UnlockActionFormatter } from '@/ViewModel/Start/Unlock/UnlockActionFormatter';
import { UnlockState } from '@/ViewModel/Start/Unlock/UnlockState';

jest.mock('@legendapp/state', () => jest.requireActual('../../../stubs/LegendAppStateStub'));

jest.mock('@/Core/Container', () => ({
    Container: { get: jest.fn(), register: jest.fn() },
}));

jest.mock('@/Database/Database', () => ({
    Database: { initialize: jest.fn(), getDatabaseKey: jest.fn() },
}));

describe('UnlockState', () => {
    let unlockState: UnlockState;
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const localization = new Localization();
    const LL = localization.getLL();
    const presenter = new UnlockPresenter(
        localization,
        new UnlockActionFormatter(localization),
        { read: () => BiometricKind.Biometrics } as unknown as BiometricKindReader,
    );
    const mockKeyfile = {
        exists: jest.fn(),
        read: jest.fn(),
    } as unknown as DatabaseKeyfileStore;
    const mockKeyWrap = {
        decryptWithPassword: jest.fn(),
    } as unknown as DatabaseKeyCipher;
    const mockBiometricVault = {
        decrypt: jest.fn(),
    } as unknown as BiometricKeyVault;
    const mockOrchestrator = {
        run: jest.fn(),
        state$: { get: jest.fn(() => StartupState.Ready) },
    } as unknown as AppStartup;
    const replace = jest.fn();
    const open = jest.fn();
    const mockRouter = { open, replace } as unknown as AppRouter;
    const mockVaultRecovery = {
        markBootAsFailed: jest.fn(),
    } as unknown as VaultRecoveryState;

    const content = { version: 1, slots: { password: {}, recovery: {} } };
    const contentWithBiometry = {
        version: 1,
        slots: { password: {}, recovery: {}, biometry: { alias: 'scribe_biometry_1', encrypted: 'encrypted-db-key' } },
    };

    beforeEach(() => {
        jest.clearAllMocks();
        unlockState = new UnlockState(
            mockLogger,
            mockKeyfile,
            mockKeyWrap,
            mockOrchestrator,
            mockRouter,
            presenter,
            mockVaultRecovery,
            mockBiometricVault,
        );
    });

    describe('unlock', () => {
        it('decrypts the keyfile, initializes the database and routes to main', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            unlockState.password$.set('master-password');

            await unlockState.unlock();

            expect(Database.initialize).toHaveBeenCalledWith(
                expect.objectContaining({ entities: expect.anything(), dbKey: 'db-key' }),
            );
            expect(mockOrchestrator.run).toHaveBeenCalledTimes(1);
            expect(mockRouter.replace).toHaveBeenCalledWith(RoutePath.HOME);
            expect(unlockState.error$.get()).toBeUndefined();
            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
        });

        it('stays locked on a wrong password without offering the recovery', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue(null);
            unlockState.password$.set('wrong-password');

            await unlockState.unlock();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorWrongPassword());
            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
            expect(Database.initialize).not.toHaveBeenCalled();
            expect(mockRouter.replace).not.toHaveBeenCalled();
        });

        it('reads a cipher authentication failure as a wrong password, never the raw crypto wording', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockImplementation(() => {
                throw new Error('Cipher final failed');
            });
            unlockState.password$.set('wrong-password');

            await unlockState.unlock();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorWrongPassword());
            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
            expect(unlockState.technicalMessage$.get()).toBe('');
            expect(Database.initialize).not.toHaveBeenCalled();
        });

        it('shows an unexpected error escaping the unlock sequence and offers the recovery', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockImplementation(() => {
                throw new Error('crypto engine unavailable');
            });
            unlockState.password$.set('master-password');

            // the promise resolves: nothing is left unhandled on the unlock screen
            await expect(unlockState.unlock()).resolves.toBeUndefined();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorVaultUnavailable());
            expect(unlockState.isRecoveryOffered$.get()).toBe(true);
            expect(unlockState.technicalMessage$.get()).toBe('crypto engine unavailable');
            expect(Database.initialize).not.toHaveBeenCalled();
        });

        it('never rejects when the post-unlock route fails', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            replace.mockImplementationOnce(() => {
                throw new Error('no route');
            });

            await expect(unlockState.unlock()).resolves.toBeUndefined();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorVaultUnavailable());
            expect(unlockState.isRecoveryOffered$.get()).toBe(true);
        });

        it('reports a keyfile failure when the file cannot be read', async () => {
            mockKeyfile.read = jest.fn().mockRejectedValue(new Error('missing'));

            await unlockState.unlock();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorKeyfile());
            expect(mockKeyWrap.decryptWithPassword).not.toHaveBeenCalled();
            expect(Database.initialize).not.toHaveBeenCalled();
        });

        it('reports an unusable vault and offers the recovery when the database fails to open', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            (Database.initialize as jest.Mock).mockRejectedValueOnce(new Error('file is not a database'));

            // the promise resolves: the failure is caught, never left unhandled
            await unlockState.unlock();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorVaultUnavailable());
            expect(unlockState.isRecoveryOffered$.get()).toBe(true);
            expect(mockOrchestrator.run).not.toHaveBeenCalled();
            expect(mockRouter.replace).not.toHaveBeenCalled();
        });

        it('reports an app-startup failure as an unusable vault too', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            mockOrchestrator.run = jest.fn().mockRejectedValue(new Error('model gate failed'));

            await unlockState.unlock();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorVaultUnavailable());
            expect(unlockState.isRecoveryOffered$.get()).toBe(true);
            expect(mockRouter.replace).not.toHaveBeenCalled();
        });

        it('hands the technical detail to the recovery screen and routes there', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            (Database.initialize as jest.Mock).mockRejectedValueOnce(new Error('file is not a database'));
            await unlockState.unlock();

            unlockState.openVaultRecovery();

            expect(mockVaultRecovery.markBootAsFailed).toHaveBeenCalledWith('file is not a database');
            expect(mockRouter.replace).toHaveBeenCalledWith(RoutePath.RECOVERY);
        });

        it('clears the recovery offer when the vault opens on a retry', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            // a prior suite step left a permanently rejecting orchestrator: re-arm it
            mockOrchestrator.run = jest.fn();
            (Database.initialize as jest.Mock).mockRejectedValueOnce(new Error('file is not a database'));
            await unlockState.unlock();
            expect(unlockState.isRecoveryOffered$.get()).toBe(true);

            await unlockState.unlock();

            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
            expect(unlockState.error$.get()).toBeUndefined();
            expect(mockRouter.replace).toHaveBeenCalledWith(RoutePath.HOME);
        });

        it('routes to recovery when the unlocked vault carries no therapist, never a second onboarding', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            mockOrchestrator.run = jest.fn().mockImplementation(async () => {
                (mockOrchestrator.state$.get as jest.Mock).mockReturnValue(StartupState.Onboarding);
            });

            await unlockState.unlock();

            expect(mockRouter.replace).toHaveBeenCalledWith(RoutePath.RECOVERY);
        });

        it('routes to the requested post-unlock route instead of the startup route', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            unlockState.postUnlockRoute$.set(RoutePath.DEV_CONSOLE);

            await unlockState.unlock();

            expect(mockRouter.replace).toHaveBeenCalledWith(RoutePath.DEV_CONSOLE);
            expect(mockRouter.replace).not.toHaveBeenCalledWith(RoutePath.HOME);
        });

        it('consumes the requested post-unlock route once: a later unlock routes normally', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            // a prior suite step left run()/state on another scenario: re-arm both
            mockOrchestrator.state$.get = jest.fn(() => StartupState.Ready);
            mockOrchestrator.run = jest.fn().mockResolvedValue(undefined);
            unlockState.postUnlockRoute$.set(RoutePath.DEV_CONSOLE);
            await unlockState.unlock();

            await unlockState.unlock();

            expect(mockRouter.replace).toHaveBeenLastCalledWith(RoutePath.HOME);
            expect(unlockState.postUnlockRoute$.get()).toBeNull();
        });

        it('clears the requested post-unlock route when the recovery is opened', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            (Database.initialize as jest.Mock).mockRejectedValueOnce(new Error('file is not a database'));
            unlockState.postUnlockRoute$.set(RoutePath.DEV_CONSOLE);
            await unlockState.unlock();

            unlockState.openVaultRecovery();

            expect(unlockState.postUnlockRoute$.get()).toBeNull();
        });

        it('toggles isBusy while unlocking', async () => {
            let resolveRun!: () => void;
            const runPromise = new Promise<void>((resolve) => {
                resolveRun = resolve;
            });
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockKeyWrap.decryptWithPassword = jest.fn().mockReturnValue('db-key');
            Database.initialize = jest.fn().mockResolvedValue({});
            mockOrchestrator.run = jest.fn().mockReturnValue(runPromise);

            const pending = unlockState.unlock();
            expect(unlockState.isBusy$.get()).toBe(true);

            resolveRun();
            await pending;
            expect(unlockState.isBusy$.get()).toBe(false);
        });
    });

    describe('reset', () => {
        it('clears the password, the error and the recovery offer', () => {
            unlockState.password$.set('master-password');
            unlockState.error$.set('vault unavailable');
            unlockState.isRecoveryOffered$.set(true);
            unlockState.technicalMessage$.set('file is not a database');

            unlockState.reset();

            expect(unlockState.password$.get()).toBe('');
            expect(unlockState.error$.get()).toBeUndefined();
            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
            expect(unlockState.technicalMessage$.get()).toBe('');
        });

        it('clears the requested post-unlock route', () => {
            unlockState.postUnlockRoute$.set(RoutePath.DEV_CONSOLE);

            unlockState.reset();

            expect(unlockState.postUnlockRoute$.get()).toBeNull();
        });

        it('hides the master password field again after a reset', () => {
            unlockState.revealPassword();
            expect(unlockState.isPasswordRevealed$.get()).toBe(true);

            unlockState.reset();

            expect(unlockState.isPasswordRevealed$.get()).toBe(false);
        });
    });

    describe('revealPassword', () => {
        it('reveals the master password field behind the biometric button', () => {
            expect(unlockState.isPasswordRevealed$.get()).toBe(false);

            unlockState.revealPassword();

            expect(unlockState.isPasswordRevealed$.get()).toBe(true);
        });
    });

    describe('openForgotPassword', () => {
        it('routes to kit code and clears the typed password and stale failures', () => {
            unlockState.password$.set('typed-password');
            unlockState.error$.set('wrong password');
            unlockState.isRecoveryOffered$.set(true);
            unlockState.technicalMessage$.set('boom');
            unlockState.postUnlockRoute$.set(RoutePath.DEV_CONSOLE);

            unlockState.openForgotPassword();

            expect(open).toHaveBeenCalledWith(RoutePath.KIT_CODE);
            expect(unlockState.password$.get()).toBe('');
            expect(unlockState.error$.get()).toBeUndefined();
            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
            expect(unlockState.technicalMessage$.get()).toBe('');
            expect(unlockState.postUnlockRoute$.get()).toBeNull();
        });
    });

    describe('unlockWithBiometry', () => {
        it('opens the vault with the dbKey unwrapped through the biometry slot', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(contentWithBiometry);
            mockBiometricVault.decrypt = jest.fn().mockResolvedValue('db-key');

            await unlockState.unlockWithBiometry();

            expect(mockBiometricVault.decrypt).toHaveBeenCalledWith(
                'scribe_biometry_1',
                'encrypted-db-key',
                LL.unlockVault.biometryTitle(),
                LL.unlockVault.biometryCancel(),
            );
            expect(Database.initialize).toHaveBeenCalledWith(
                expect.objectContaining({ entities: expect.anything(), dbKey: 'db-key' }),
            );
            expect(mockRouter.replace).toHaveBeenCalledWith(RoutePath.HOME);
            expect(unlockState.error$.get()).toBeUndefined();
        });

        it('falls back silently to the password field when the user cancels the prompt', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(contentWithBiometry);
            mockBiometricVault.decrypt = jest.fn().mockRejectedValue(new Error('User canceled the biometric prompt'));

            await unlockState.unlockWithBiometry();

            expect(unlockState.error$.get()).toBeUndefined();
            expect(unlockState.isRecoveryOffered$.get()).toBe(false);
            expect(Database.initialize).not.toHaveBeenCalled();
            expect(mockRouter.replace).not.toHaveBeenCalled();
        });

        it('reports an unavailable biometry when the hardware key was invalidated', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(contentWithBiometry);
            mockBiometricVault.decrypt = jest.fn().mockRejectedValue(new Error('Key permanently invalidated'));

            await unlockState.unlockWithBiometry();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorBiometryUnavailable());
            expect(Database.initialize).not.toHaveBeenCalled();
        });

        it('reports an unavailable biometry when the slot unwrap rejects', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(contentWithBiometry);
            mockBiometricVault.decrypt = jest.fn().mockRejectedValue(new Error('AEADBadTagException'));

            await unlockState.unlockWithBiometry();

            expect(unlockState.error$.get()).toBe(LL.unlockVault.errorBiometryUnavailable());
            expect(Database.initialize).not.toHaveBeenCalled();
        });

        it('does nothing without a biometry slot in the keyfile', async () => {
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockBiometricVault.decrypt = jest.fn();

            await unlockState.unlockWithBiometry();

            expect(mockBiometricVault.decrypt).not.toHaveBeenCalled();
            expect(unlockState.hasBiometrySlot$.get()).toBe(false);
            expect(unlockState.error$.get()).toBeUndefined();
            expect(Database.initialize).not.toHaveBeenCalled();
        });
    });

    describe('refreshBiometrySlot', () => {
        it('exposes a present biometry slot', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            mockKeyfile.read = jest.fn().mockResolvedValue(contentWithBiometry);

            await unlockState.refreshBiometrySlot();
            expect(unlockState.hasBiometrySlot$.get()).toBe(true);
        });

        it('reports no slot when the keyfile carries none', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            mockKeyfile.read = jest.fn().mockResolvedValue(content);

            await unlockState.refreshBiometrySlot();
            expect(unlockState.hasBiometrySlot$.get()).toBe(false);
        });

        it('reports no slot instead of throwing when the keyfile is unreadable', async () => {
            mockKeyfile.exists = jest.fn().mockRejectedValue(new Error('io error'));

            await unlockState.refreshBiometrySlot();
            expect(unlockState.hasBiometrySlot$.get()).toBe(false);
        });
    });

    describe('unlockWithBiometryIfAvailable', () => {
        it('attempts the biometric unlock when a slot is present', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            mockKeyfile.read = jest.fn().mockResolvedValue(contentWithBiometry);
            mockBiometricVault.decrypt = jest.fn().mockResolvedValue('db-key');

            await unlockState.unlockWithBiometryIfAvailable();

            expect(mockBiometricVault.decrypt).toHaveBeenCalledTimes(1);
            expect(Database.initialize).toHaveBeenCalledWith(
                expect.objectContaining({ entities: expect.anything(), dbKey: 'db-key' }),
            );
        });

        it('never prompts when no slot is present', async () => {
            mockKeyfile.exists = jest.fn().mockResolvedValue(true);
            mockKeyfile.read = jest.fn().mockResolvedValue(content);
            mockBiometricVault.decrypt = jest.fn();

            await unlockState.unlockWithBiometryIfAvailable();

            expect(mockBiometricVault.decrypt).not.toHaveBeenCalled();
            expect(Database.initialize).not.toHaveBeenCalled();
        });
    });

    describe('view', () => {
        it('publishes the password action, the typed password, the failure and the recovery offer', () => {
            unlockState.setPassword('typed-password');
            unlockState.error$.set(LL.unlockVault.errorWrongPassword());
            unlockState.isRecoveryOffered$.set(true);

            const view = unlockState.view$.get();

            expect(unlockState.password$.get()).toBe('typed-password');
            expect(view.password).toBe('typed-password');
            expect(view.error).toBe(LL.unlockVault.errorWrongPassword());
            expect(view.isRecoveryOffered).toBe(true);
            expect(view.isBusy).toBe(false);
            expect(view.action.isPasswordFieldVisible).toBe(true);
            expect(view.action.isBiometricPrimary).toBe(false);
            expect(view.action.primaryLabel).toBe(LL.unlockVault.submit());
        });

        it('publishes the biometric action once a biometric slot is present', () => {
            unlockState.hasBiometrySlot$.set(true);

            const view = unlockState.view$.get();

            expect(view.action.isPasswordFieldVisible).toBe(false);
            expect(view.action.isBiometricPrimary).toBe(true);
            expect(view.action.primaryLabel).toBe(LL.unlock.withBiometrics());
            expect(view.action.hasPasswordLink).toBe(true);
        });
    });
});
