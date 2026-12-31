import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { RoutePath } from '@/Navigation';
import { Database } from '@/Database/Database';
import { DatabaseSurvivalProbe } from '@/Database/DatabaseSurvivalProbe';
import { Localization } from '@/Localization';
import {
    Cryptography,
    DatabaseKeyCipher,
    type DatabaseKeyfileContent,
    DatabaseKeyfileStore,
    RecoveryCode,
} from '@/Security';
import { AppStartup, StartupState } from '@/ViewModel/Start/AppStartup';
import { KitCodeResult } from '@/ViewModel/Start/KitRecovery/Value/KitCodeResult';
import { KitPasswordResult } from '@/ViewModel/Start/KitRecovery/Value/KitPasswordResult';
import { KitRecoveryPresenter } from '@/ViewModel/Start/KitRecovery/KitRecoveryPresenter';
import { KitRecoveryState } from '@/ViewModel/Start/KitRecovery/KitRecoveryState';
import { PasswordStrengthFormatter } from '@/ViewModel/Start/PasswordStrengthFormatter';
import { VaultRecoveryState } from '@/ViewModel/Start/Recovery/VaultRecoveryState';

jest.mock('@legendapp/state', () => jest.requireActual('../../../stubs/LegendAppStateStub'));

jest.mock('@/Core/Container', () => ({
    Container: { register: jest.fn(), get: jest.fn() },
}));

jest.mock('@/Database/Database', () => ({
    Database: { initialize: jest.fn() },
}));

jest.mock('@/Database/DatabaseSurvivalProbe', () => ({
    DatabaseSurvivalProbe: { run: jest.fn() },
}));

type LoggerMock = {
    debug: jest.Mock;
    info: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
};

const makeLogger = (): LoggerMock => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
});

const loggedTextOf = (logger: LoggerMock): string =>
    JSON.stringify([logger.debug.mock.calls, logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);

const makeRouter = () => ({
    replace: jest.fn(),
});

const CONTENT = new DatabaseKeyfileStore().parse(
    JSON.stringify({
        version: 1,
        slots: {
            password: { salt: 'password-salt', encrypted: 'password-secret' },
            recovery: { salt: 'recovery-salt', encrypted: 'recovery-secret' },
            biometry: { alias: 'scribe_biometry_1', encrypted: 'native-ciphertext' },
        },
    }),
);
const UPDATED_CONTENT = new DatabaseKeyfileStore().parse(
    JSON.stringify({
        version: 1,
        slots: {
            password: { salt: 'password-salt', encrypted: 'new-password-secret' },
            recovery: { salt: 'recovery-salt', encrypted: 'recovery-secret' },
            biometry: { alias: 'scribe_biometry_1', encrypted: 'native-ciphertext' },
        },
    }),
);

const VALID_CODE = 'ABCD-EFGH-JKLM';
const VALID_CODE_PASTED = ' abcd efgh jklm ';
const NEW_PASSWORD = 'new-correct-horse-99';
const DB_KEY = 'recovered-db-key';

interface HarnessOptions {
    read?: jest.Mock;
    write?: jest.Mock;
    decryptWithRecoveryCode?: jest.Mock;
    changePassword?: jest.Mock;
    startupState?: StartupState;
}

const createHarness = (options: HarnessOptions = {}) => {
    const logger = makeLogger();
    const localization = new Localization();
    const read = options.read ?? jest.fn().mockResolvedValue(CONTENT);
    const write = options.write ?? jest.fn().mockResolvedValue(undefined);
    const decryptWithRecoveryCode = options.decryptWithRecoveryCode ?? jest.fn().mockReturnValue(DB_KEY);
    const changePassword = options.changePassword ?? jest.fn().mockReturnValue(UPDATED_CONTENT);
    const keyfile = { read, write } as unknown as DatabaseKeyfileStore;
    const keyEncryption = { decryptWithRecoveryCode, changePassword } as unknown as DatabaseKeyCipher;
    const appStartup = {
        run: jest.fn().mockResolvedValue(undefined),
        state$: { get: jest.fn(() => options.startupState ?? StartupState.Ready) },
    } as unknown as AppStartup;
    const router = makeRouter();
    const orphanVaultReset = {
        markBootAsFailed: jest.fn(),
        proposeResetFromMissingKit: jest.fn(),
    } as unknown as VaultRecoveryState;
    const presenter = new KitRecoveryPresenter(localization, new PasswordStrengthFormatter(localization));
    const state = new KitRecoveryState(
        logger as unknown as AppLogger,
        keyfile,
        keyEncryption,
        appStartup,
        router as unknown as AppRouter,
        orphanVaultReset,
        presenter,
    );

    return {
        state,
        logger,
        localization,
        read,
        write,
        decryptWithRecoveryCode,
        changePassword,
        appStartup,
        router,
        orphanVaultReset,
    };
};

const verifyWithHarness = async (harness: ReturnType<typeof createHarness>): Promise<void> => {
    harness.state.setCode(VALID_CODE);
    await harness.state.verifyCode();
};

const fillValidPassword = (state: KitRecoveryState): void => {
    state.setPassword(NEW_PASSWORD);
    state.setConfirmation(NEW_PASSWORD);
};

describe(KitRecoveryState, () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.mocked(Database.initialize).mockResolvedValue({} as never);
        jest.mocked(DatabaseSurvivalProbe.run).mockResolvedValue(undefined);
    });

    describe('verifyCode', () => {
        it('canonicalizes a lowercase pasted code, clears it and routes to the new password', async () => {
            const harness = createHarness();
            harness.state.setCode(VALID_CODE_PASTED);

            await harness.state.verifyCode();

            expect(harness.decryptWithRecoveryCode).toHaveBeenCalledWith(CONTENT, VALID_CODE);
            expect(harness.state.isCodeVerified$.get()).toBe(true);
            expect(harness.state.code$.get()).toBe('');
            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Idle);
            expect(harness.router.replace).toHaveBeenCalledWith(RoutePath.KIT_NEW_PASSWORD);
        });

        it('ignores an incomplete code without reading the keyfile', async () => {
            const harness = createHarness();
            harness.state.setCode('ABCD-EFGH');

            await harness.state.verifyCode();

            expect(harness.read).not.toHaveBeenCalled();
            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Idle);
        });

        it('ignores a second verification while one is still running', async () => {
            const harness = createHarness();
            harness.state.setCode(VALID_CODE);
            harness.state.codeResult$.set(KitCodeResult.Verifying);

            await harness.state.verifyCode();

            expect(harness.read).not.toHaveBeenCalled();
        });

        it('marks a refused code without erasing or navigating and never logs the code', async () => {
            const harness = createHarness({ decryptWithRecoveryCode: jest.fn().mockReturnValue(null) });
            harness.state.setCode(VALID_CODE);

            await harness.state.verifyCode();

            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Refused);
            expect(harness.state.isCodeVerified$.get()).toBe(false);
            expect(harness.write).not.toHaveBeenCalled();
            expect(harness.router.replace).not.toHaveBeenCalled();
            expect(loggedTextOf(harness.logger)).not.toContain(VALID_CODE);
            expect(loggedTextOf(harness.logger)).not.toContain('ABCDEFGHJKLM');
        });

        it('reports an unreadable keyfile without logging the code', async () => {
            const harness = createHarness({ read: jest.fn().mockRejectedValue(new Error('corrupt keyfile')) });
            harness.state.setCode(VALID_CODE);

            await harness.state.verifyCode();

            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Unreadable);
            expect(loggedTextOf(harness.logger)).not.toContain(VALID_CODE);
            expect(loggedTextOf(harness.logger)).not.toContain('ABCDEFGHJKLM');
        });

        it('reports an unexpected crypto failure as an unreadable keyfile', async () => {
            const harness = createHarness({
                decryptWithRecoveryCode: jest.fn().mockImplementation(() => {
                    throw new Error('crypto bridge broken');
                }),
            });
            harness.state.setCode(VALID_CODE);

            await harness.state.verifyCode();

            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Unreadable);
            expect(harness.router.replace).not.toHaveBeenCalled();
        });
    });

    describe('setCode', () => {
        it('clears a refused outcome when the user edits the code', () => {
            const harness = createHarness();
            harness.state.codeResult$.set(KitCodeResult.Refused);

            harness.state.setCode('ABCD');

            expect(harness.state.code$.get()).toBe('ABCD');
            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Idle);
        });

        it('keeps a non-refused outcome when the user edits the code', () => {
            const harness = createHarness();
            harness.state.codeResult$.set(KitCodeResult.Unreadable);

            harness.state.setCode('ABCD');

            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Unreadable);
        });
    });

    describe('saveNewPassword', () => {
        it('replaces the forgotten password, keeps the recovery and biometry slots and opens the vault', async () => {
            const crypto = new Cryptography();
            const recovery = new RecoveryCode();
            const realCipher = new DatabaseKeyCipher(crypto, recovery);
            const store = new DatabaseKeyfileStore();
            const dbKey = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b8550';
            const oldPassword = 'correct-horse-42';
            let storedContent = store.parse(
                JSON.stringify(
                    realCipher.withBiometrySlot(
                        realCipher.create({
                            dbKey,
                            password: oldPassword,
                            recoveryCode: VALID_CODE,
                            therapistUuid: 'thera-1',
                        }),
                        'scribe_biometry_1',
                        'native-ciphertext',
                    ),
                ),
            );
            const keyfile = {
                read: jest.fn(async () => storedContent),
                write: jest.fn(async (content: DatabaseKeyfileContent) => {
                    storedContent = store.parse(JSON.stringify(content));
                }),
            } as unknown as DatabaseKeyfileStore;
            const appStartup = {
                run: jest.fn().mockResolvedValue(undefined),
                state$: { get: jest.fn(() => StartupState.Ready) },
            } as unknown as AppStartup;
            const router = makeRouter();
            const orphanVaultReset = {
                markBootAsFailed: jest.fn(),
                proposeResetFromMissingKit: jest.fn(),
            } as unknown as VaultRecoveryState;
            const logger = makeLogger();
            const state = new KitRecoveryState(
                logger as unknown as AppLogger,
                keyfile,
                realCipher,
                appStartup,
                router as unknown as AppRouter,
                orphanVaultReset,
                new KitRecoveryPresenter(new Localization(), new PasswordStrengthFormatter(new Localization())),
            );
            state.setCode('abcdefghjklm');

            await state.verifyCode();
            state.setPassword(NEW_PASSWORD);
            state.setConfirmation(NEW_PASSWORD);
            await state.saveNewPassword();

            expect(realCipher.decryptWithPassword(storedContent, oldPassword)).toBeNull();
            expect(realCipher.decryptWithPassword(storedContent, NEW_PASSWORD)).toBe(dbKey);
            expect(realCipher.decryptWithRecoveryCode(storedContent, VALID_CODE)).toBe(dbKey);
            expect(storedContent.slots.biometry).toEqual({ alias: 'scribe_biometry_1', encrypted: 'native-ciphertext' });
            expect(Database.initialize).toHaveBeenCalledWith(expect.objectContaining({ dbKey }));
            expect(appStartup.run).toHaveBeenCalledTimes(1);
            expect(router.replace).toHaveBeenLastCalledWith(RoutePath.HOME);
            expect(state.code$.get()).toBe('');
            expect(state.password$.get()).toBe('');
            expect(state.confirmation$.get()).toBe('');
            expect(state.isCodeVerified$.get()).toBe(false);
            expect((state as unknown as { dbKey: string | null }).dbKey).toBeNull();
            expect(loggedTextOf(logger)).not.toContain(NEW_PASSWORD);
            expect(loggedTextOf(logger)).not.toContain(VALID_CODE);
            expect(loggedTextOf(logger)).not.toContain(dbKey);
        }, 15000);

        it('ignores a save while another save is already running', async () => {
            const harness = createHarness();
            harness.state.passwordResult$.set(KitPasswordResult.Saving);
            fillValidPassword(harness.state);

            await harness.state.saveNewPassword();

            expect(harness.read).not.toHaveBeenCalled();
        });

        it('rejects a password shorter than the creation minimum', async () => {
            const harness = createHarness();
            harness.state.setPassword('short');
            harness.state.setConfirmation('short');

            await harness.state.saveNewPassword();

            expect(harness.state.validationError$.get()).toBe(harness.localization.getLL().kitRecovery.passwordTooShort());
            expect(harness.read).not.toHaveBeenCalled();
            expect(harness.state.passwordResult$.get()).toBe(KitPasswordResult.Idle);
        });

        it('rejects a confirmation that does not match the password', async () => {
            const harness = createHarness();
            await verifyWithHarness(harness);
            harness.state.setPassword(NEW_PASSWORD);
            harness.state.setConfirmation('another-password-99');

            await harness.state.saveNewPassword();

            expect(harness.state.validationError$.get()).toBe(harness.localization.getLL().kitRecovery.passwordMismatch());
            expect(harness.write).not.toHaveBeenCalled();
        });

        it('returns to code entry when no code was verified', async () => {
            const harness = createHarness();
            fillValidPassword(harness.state);

            await harness.state.saveNewPassword();

            expect(harness.router.replace).toHaveBeenCalledWith(RoutePath.KIT_CODE);
            expect(harness.read).not.toHaveBeenCalled();
        });

        it('reports a failed save when the keyfile cannot be read', async () => {
            const harness = createHarness();
            await verifyWithHarness(harness);
            harness.read.mockRejectedValue(new Error('disk read failure'));
            fillValidPassword(harness.state);

            await harness.state.saveNewPassword();

            expect(harness.state.passwordResult$.get()).toBe(KitPasswordResult.Failed);
            expect(harness.state.password$.get()).toBe(NEW_PASSWORD);
            expect(harness.router.replace).not.toHaveBeenCalledWith(RoutePath.HOME);
            expect(loggedTextOf(harness.logger)).not.toContain(NEW_PASSWORD);
        });

        it('reports a failed save when the password slot cannot be re-encrypted', async () => {
            const harness = createHarness({
                changePassword: jest.fn().mockImplementation(() => {
                    throw new Error('crypto failure');
                }),
            });
            await verifyWithHarness(harness);
            fillValidPassword(harness.state);

            await harness.state.saveNewPassword();

            expect(harness.state.passwordResult$.get()).toBe(KitPasswordResult.Failed);
            expect(harness.write).not.toHaveBeenCalled();
        });

        it('reports a failed save when the keyfile cannot be written and keeps the secrets for retry', async () => {
            const write = jest
                .fn()
                .mockRejectedValueOnce(new Error('disk full'))
                .mockResolvedValueOnce(undefined);
            const harness = createHarness({
                write,
                decryptWithRecoveryCode: jest.fn().mockReturnValue(DB_KEY),
            });
            await verifyWithHarness(harness);
            fillValidPassword(harness.state);

            await harness.state.saveNewPassword();

            expect(harness.state.passwordResult$.get()).toBe(KitPasswordResult.Failed);
            expect(harness.state.password$.get()).toBe(NEW_PASSWORD);
            expect((harness.state as unknown as { dbKey: string | null }).dbKey).toBe(DB_KEY);
            expect(harness.router.replace).not.toHaveBeenCalledWith(RoutePath.HOME);
            expect(loggedTextOf(harness.logger)).not.toContain(NEW_PASSWORD);
        });

        it('retries a failed keyfile write with the kept password', async () => {
            const write = jest
                .fn()
                .mockRejectedValueOnce(new Error('disk full'))
                .mockResolvedValueOnce(undefined);
            const harness = createHarness({ write });
            await verifyWithHarness(harness);
            fillValidPassword(harness.state);
            await harness.state.saveNewPassword();

            await harness.state.saveNewPassword();

            expect(write).toHaveBeenCalledTimes(2);
            expect(harness.router.replace).toHaveBeenLastCalledWith(RoutePath.HOME);
        });

        it('falls back to the recovery screen when the vault fails to open', async () => {
            const harness = createHarness();
            await verifyWithHarness(harness);
            fillValidPassword(harness.state);
            jest.mocked(Database.initialize).mockRejectedValue(new Error('database locked'));

            await harness.state.saveNewPassword();

            expect(harness.orphanVaultReset.markBootAsFailed).toHaveBeenCalledWith('database locked');
            expect(harness.router.replace).toHaveBeenCalledWith(RoutePath.RECOVERY);
            expect(harness.state.password$.get()).toBe('');
            expect((harness.state as unknown as { dbKey: string | null }).dbKey).toBeNull();
        });

        it('routes to recovery when the opened vault carries no therapist', async () => {
            const harness = createHarness({ startupState: StartupState.Onboarding });
            await verifyWithHarness(harness);
            fillValidPassword(harness.state);

            await harness.state.saveNewPassword();

            expect(harness.router.replace).toHaveBeenLastCalledWith(RoutePath.RECOVERY);
            expect(harness.orphanVaultReset.markBootAsFailed).not.toHaveBeenCalled();
        });

        it('stays on the screen when the startup has no route yet', async () => {
            const harness = createHarness({ startupState: StartupState.Booting });
            await verifyWithHarness(harness);
            fillValidPassword(harness.state);
            const nbReplaceCalls = harness.router.replace.mock.calls.length;

            await harness.state.saveNewPassword();

            expect(harness.router.replace.mock.calls.length).toBe(nbReplaceCalls);
        });
    });

    describe('setters', () => {
        it('clears the validation error when the password changes', () => {
            const harness = createHarness();
            harness.state.validationError$.set('previous error');

            harness.state.setPassword('typed');

            expect(harness.state.password$.get()).toBe('typed');
            expect(harness.state.validationError$.get()).toBeNull();
        });

        it('clears the validation error when the confirmation changes', () => {
            const harness = createHarness();
            harness.state.validationError$.set('previous error');

            harness.state.setConfirmation('typed');

            expect(harness.state.confirmation$.get()).toBe('typed');
            expect(harness.state.validationError$.get()).toBeNull();
        });
    });

    describe('reset and cleanup', () => {
        it('clears every secret, outcome and the decrypted dbKey', async () => {
            const harness = createHarness();
            await verifyWithHarness(harness);
            harness.state.setPassword(NEW_PASSWORD);
            harness.state.setConfirmation(NEW_PASSWORD);
            harness.state.validationError$.set('error');
            harness.state.passwordResult$.set(KitPasswordResult.Failed);

            harness.state.reset();

            expect(harness.state.code$.get()).toBe('');
            expect(harness.state.codeResult$.get()).toBe(KitCodeResult.Idle);
            expect(harness.state.isCodeVerified$.get()).toBe(false);
            expect(harness.state.password$.get()).toBe('');
            expect(harness.state.confirmation$.get()).toBe('');
            expect(harness.state.passwordResult$.get()).toBe(KitPasswordResult.Idle);
            expect(harness.state.validationError$.get()).toBeNull();
            expect((harness.state as unknown as { dbKey: string | null }).dbKey).toBeNull();
        });

        it('clearCodeEntry clears the typed code without dropping a verified dbKey', async () => {
            const harness = createHarness();
            await verifyWithHarness(harness);

            harness.state.clearCodeEntry();

            expect(harness.state.code$.get()).toBe('');
            expect(harness.state.isCodeVerified$.get()).toBe(true);
            expect((harness.state as unknown as { dbKey: string | null }).dbKey).toBe(DB_KEY);
        });
    });

    describe('view', () => {
        it('splits the typed code into its fixed display groups', () => {
            const harness = createHarness();

            harness.state.setCode('abcd-ef');

            expect(harness.state.codeView$.get().codeGroups).toEqual(['ABCD', 'EF', '']);
        });

        it('accepts a complete typed code', () => {
            const harness = createHarness();

            harness.state.setCode(VALID_CODE);

            expect(harness.state.codeView$.get().isCodeValid).toBe(true);
        });

        it('rejects an incomplete typed code', () => {
            const harness = createHarness();

            harness.state.setCode('ABCD-EF');

            expect(harness.state.codeView$.get().isCodeValid).toBe(false);
        });

        it('carries the typed fields, the strength gauge, the save outcome and the validation message', () => {
            const harness = createHarness();

            harness.state.setPassword('password');
            harness.state.setConfirmation('password');
            harness.state.passwordResult$.set(KitPasswordResult.Saving);
            harness.state.validationError$.set('too short');
            const view = harness.state.newPasswordView$.get();

            expect(view.password).toBe('password');
            expect(view.confirmation).toBe('password');
            expect(view.strength.label).toBe(harness.localization.getLL().vault.strength0());
            expect(view.result).toBe(KitPasswordResult.Saving);
            expect(view.validationError).toBe('too short');
        });
    });

    describe('navigation actions', () => {
        it('routes to code entry with a clean state', async () => {
            const harness = createHarness();
            await verifyWithHarness(harness);
            harness.state.setPassword(NEW_PASSWORD);

            harness.state.openCodeEntry();

            expect(harness.router.replace).toHaveBeenLastCalledWith(RoutePath.KIT_CODE);
            expect(harness.state.password$.get()).toBe('');
            expect(harness.state.isCodeVerified$.get()).toBe(false);
            expect((harness.state as unknown as { dbKey: string | null }).dbKey).toBeNull();
        });

        it('routes to the missing-kit screen with a clean state', async () => {
            const harness = createHarness();
            harness.state.setCode(VALID_CODE);
            harness.state.setPassword(NEW_PASSWORD);

            harness.state.openMissing();

            expect(harness.router.replace).toHaveBeenLastCalledWith(RoutePath.KIT_MISSING);
            expect(harness.state.code$.get()).toBe('');
            expect(harness.state.password$.get()).toBe('');
        });

        it('routes back to the password unlock screen with a clean state', async () => {
            const harness = createHarness();
            harness.state.setCode(VALID_CODE);

            harness.state.retryPassword();

            expect(harness.router.replace).toHaveBeenLastCalledWith(RoutePath.UNLOCK);
            expect(harness.state.code$.get()).toBe('');
        });

        it('routes to the B3 confirmation with a clean state', async () => {
            const harness = createHarness();
            harness.state.setPassword(NEW_PASSWORD);

            harness.state.openResetConfirmation();

            expect(harness.orphanVaultReset.proposeResetFromMissingKit).toHaveBeenCalledTimes(1);
            expect(harness.router.replace).toHaveBeenLastCalledWith(RoutePath.RECOVERY);
            expect(harness.state.password$.get()).toBe('');
        });
    });
});
