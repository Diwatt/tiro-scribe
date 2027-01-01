jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(),
    },
}));

import type { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Therapist } from '@/Entity';
import { Localization } from '@/Localization';
import { TherapistRepository } from '@/Repository/TherapistRepository';
jest.mock('@/Database/Database', () => ({
    Database: { getDatabaseKey: jest.fn(() => 'db-key') },
}));

import type { BiometricKeyVault, DatabaseKeyCipher, DatabaseKeyfileStore, RecoveryKitExporter } from '@/Security';
import type { ActivityBarState } from '@/ViewModel/Activity/ActivityBarState';
import type { AppStartup } from '@/ViewModel/Start/AppStartup';
import { RecoveryKitStepState } from '@/ViewModel/Onboarding/RecoveryKitStepState';
import { VaultKeyCollection } from '@/ViewModel/Start/Value/VaultKeyCollection';

const KEYFILE_WITHOUT_BIOMETRY = { version: 1, slots: { password: {}, recovery: {} } };
const KEYFILE_WITH_BIOMETRY = { version: 1, slots: { password: {}, recovery: {}, biometry: { alias: 'a', encrypted: 'e' } } };

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeState = () => {
    const logger = makeLogger();
    const recoveryKit = {
        copyToClipboard: jest.fn(async () => undefined),
        generatePdf: jest.fn(async () => 'uri'),
        share: jest.fn(async () => undefined),
    } as unknown as RecoveryKitExporter;
    const keyfile = { write: jest.fn(async () => undefined) };
    const keyEncryption = {
        create: jest.fn(() => KEYFILE_WITHOUT_BIOMETRY),
        createBiometryAlias: jest.fn(() => 'scribe_biometry_1'),
        withBiometrySlot: jest.fn(() => KEYFILE_WITH_BIOMETRY),
    };
    const biometricKeyVault = {
        createWrappingKey: jest.fn(async () => undefined),
        wrap: jest.fn(async () => 'native-ciphertext'),
        delete: jest.fn(async () => undefined),
    };
    const globalActivityStatus = { setStatus: jest.fn(), reset: jest.fn() } as unknown as ActivityBarState;
    const localization = {
        getLL: () => ({
            onboarding: {
                errorConfirmSaveCode: () => 'confirm the code save',
                errorEncounterLost: () => 'encounter lost',
                errorSaveAccount: () => 'save failed',
            },
            kitStep: { errorEnableBiometry: () => 'biometry failed' },
            unlockVault: { biometryTitle: () => 'biometric title', biometryCancel: () => 'biometric cancel' },
        }),
    } as unknown as Localization;
    const appStartup = { run: jest.fn(async () => undefined) };
    const therapistRepository = { persist: jest.fn(async () => undefined) };
    const appRouter = { replace: jest.fn() };
    (Container.get as jest.Mock).mockImplementation((key: unknown) => {
        if (key === TherapistRepository) {
            return therapistRepository;
        }

        return appRouter;
    });
    const state = new RecoveryKitStepState(
        logger,
        recoveryKit,
        new VaultKeyCollection(
            keyfile as unknown as DatabaseKeyfileStore,
            keyEncryption as unknown as DatabaseKeyCipher,
            biometricKeyVault as unknown as BiometricKeyVault,
        ),
        globalActivityStatus,
        localization,
        appStartup as unknown as AppStartup,
    );
    const therapist = new Therapist({ name: 'Marie Curie', email: 'm@tiro.dev', defaultLanguageTag: 'en' });
    state.setPendingTherapistProvider({ getPendingTherapist: () => therapist });
    state.setPendingPasswordProvider({ getPendingPassword: () => 'correct-horse-42' });
    state.recoveryCode$.set('ABCD-EFGH-JKLM');

    return { state, therapist, keyfile, keyEncryption, biometricKeyVault, therapistRepository, appStartup, appRouter };
};

describe('RecoveryKitStepState.finalize', () => {
    it('writes the password and recovery slots without biometry by default', async () => {
        const { state, keyfile, biometricKeyVault, therapistRepository, appStartup } = makeState();

        await state.finalize(true);

        expect(biometricKeyVault.createWrappingKey).not.toHaveBeenCalled();
        expect(biometricKeyVault.wrap).not.toHaveBeenCalled();
        expect(keyfile.write).toHaveBeenCalledWith(KEYFILE_WITHOUT_BIOMETRY);
        expect(therapistRepository.persist).toHaveBeenCalled();
        expect(appStartup.run).toHaveBeenCalled();
    });

    it('enrolls the biometry slot before writing the keyfile when requested', async () => {
        const { state, keyfile, keyEncryption, biometricKeyVault } = makeState();
        state.isBiometryRequested$.set(true);

        await state.finalize(true);

        expect(biometricKeyVault.createWrappingKey).toHaveBeenCalledWith('scribe_biometry_1');
        expect(biometricKeyVault.wrap).toHaveBeenCalledWith('scribe_biometry_1', 'db-key', 'biometric title', 'biometric cancel');
        expect(keyEncryption.withBiometrySlot).toHaveBeenCalledWith(KEYFILE_WITHOUT_BIOMETRY, 'scribe_biometry_1', 'native-ciphertext');
        expect(keyfile.write).toHaveBeenCalledWith(KEYFILE_WITH_BIOMETRY);
        expect(biometricKeyVault.delete).not.toHaveBeenCalled();
    });

    it('deletes the hardware key and still creates the vault without biometry when the enrollment prompt fails', async () => {
        const { state, keyfile, biometricKeyVault, therapistRepository } = makeState();
        biometricKeyVault.wrap.mockRejectedValue(new Error('Biometric prompt canceled'));
        state.isBiometryRequested$.set(true);

        await state.finalize(true);

        expect(biometricKeyVault.delete).toHaveBeenCalledWith('scribe_biometry_1');
        expect(keyfile.write).toHaveBeenCalledWith(KEYFILE_WITHOUT_BIOMETRY);
        expect(therapistRepository.persist).toHaveBeenCalled();
        expect(state.error$.get()).toBeUndefined();
    });

    it('refuses to finalize without the recovery code save confirmation', async () => {
        const { state, keyfile } = makeState();
        state.isBiometryRequested$.set(true);

        await state.finalize(false);

        expect(keyfile.write).not.toHaveBeenCalled();
        expect(state.error$.get()).toBe('confirm the code save');
    });
});

describe('RecoveryKitStepState recovery code', () => {
    it('splits the generated code into its display groups', () => {
        const { state } = makeState();

        expect(state.getCodeGroups()).toEqual(['ABCD', 'EFGH', 'JKLM']);
    });

    it('toggles the biometry request on then off', () => {
        const { state } = makeState();

        state.toggleBiometryRequested();
        expect(state.isBiometryRequested$.get()).toBe(true);

        state.toggleBiometryRequested();
        expect(state.isBiometryRequested$.get()).toBe(false);
    });
});

describe('RecoveryKitStepState.reset', () => {
    it('clears the biometry request', () => {
        const { state } = makeState();
        state.isBiometryRequested$.set(true);

        state.reset();

        expect(state.isBiometryRequested$.get()).toBe(false);
    });
});
