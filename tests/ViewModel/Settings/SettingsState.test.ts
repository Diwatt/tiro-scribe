jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import type { AppConfig } from '@/Core/AppConfig';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { RoutePath } from '@/Navigation';
import { Therapist } from '@/Entity';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import { Localization } from '@/Localization';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
jest.mock('@/Database/Database', () => ({
    Database: { getDatabaseKey: jest.fn(() => 'db-key') },
}));

import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import type { BiometricKeyVault, DatabaseKeyCipher, DatabaseKeyfileStore } from '@/Security';
import { StorageFootprint } from '@/Service/Value/StorageFootprint';
import type { StorageFootprintReader } from '@/Service/StorageFootprintReader';
import { SettingsPresenter } from '@/ViewModel/Settings/SettingsPresenter';
import { SettingsState } from '@/ViewModel/Settings/SettingsState';
import { SourceCollection } from '@/ViewModel/Settings/Value/SourceCollection';
import { VaultKeyCollection } from '@/ViewModel/Start/Value/VaultKeyCollection';

const display = new SettingsFormatter(new Localization());

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const KEYFILE_WITHOUT_BIOMETRY = { version: 1, slots: { password: {}, recovery: {} } };
const KEYFILE_WITH_BIOMETRY = { version: 1, slots: { password: {}, recovery: {}, biometry: { alias: 'a', encrypted: 'e' } } };

interface Sources {
    therapist?: Therapist | undefined;
    keyfile?: unknown;
    hasKeyfile?: boolean;
    storageFootprint?: StorageFootprint | Error;
}

const makeState = (sources: Sources = {}) => {
    const logger = makeLogger();
    const appRouter = { back: jest.fn(), open: jest.fn() } as unknown as AppRouter;
    const storageFootprint = sources.storageFootprint ?? new StorageFootprint(1_000_000, 2_000_000, 3_000_000);
    const queueItemRepository = {
        find: jest.fn().mockResolvedValue([]),
        persistMany: jest.fn(),
        delete: jest.fn(),
    } as unknown as QueueItemRepository;
    const keyfile = {
        exists: jest.fn().mockResolvedValue(sources.hasKeyfile ?? true),
        read: jest.fn().mockResolvedValue(sources.keyfile ?? KEYFILE_WITHOUT_BIOMETRY),
        write: jest.fn(async () => undefined),
    };
    const keyEncryption = {
        createBiometryAlias: jest.fn(() => 'scribe_biometry_1'),
        withBiometrySlot: jest.fn(() => KEYFILE_WITH_BIOMETRY),
        revokeBiometrySlot: jest.fn(() => KEYFILE_WITHOUT_BIOMETRY),
    };
    const biometricKeyVault = {
        createWrappingKey: jest.fn(async () => undefined),
        wrap: jest.fn(async () => 'native-ciphertext'),
        delete: jest.fn(async () => undefined),
    };
    const localization = {
        getLL: () => ({
            securityPage: { errorBiometry: () => 'biometry toggle failed' },
            unlockVault: { biometryTitle: () => 'biometric title', biometryCancel: () => 'biometric cancel' },
        }),
    } as unknown as Localization;
    const presenter = new SettingsPresenter(localization, display);
    const state = new SettingsState(
        { isScenarioMode: false } as unknown as AppConfig,
        appRouter,
        new SourceCollection(
            { findCurrent: jest.fn().mockResolvedValue(sources.therapist), persist: jest.fn() } as unknown as TherapistRepository,
            queueItemRepository,
            {
                measure:
                    storageFootprint instanceof Error
                        ? jest.fn().mockRejectedValue(storageFootprint)
                        : jest.fn().mockResolvedValue(storageFootprint),
            } as unknown as StorageFootprintReader,
        ),
        logger,
        new VaultKeyCollection(
            keyfile as unknown as DatabaseKeyfileStore,
            keyEncryption as unknown as DatabaseKeyCipher,
            biometricKeyVault as unknown as BiometricKeyVault,
        ),
        localization,
        presenter,
    );

    return { state, appRouter, logger, queueItemRepository, keyfile, keyEncryption, biometricKeyVault };
};

describe('SettingsState.load', () => {
    it('reads the profile from the therapist row', async () => {
        const therapist = new Therapist({ name: 'Marie Curie', email: 'm@tiro.dev', defaultLanguageTag: 'en' });
        const { state } = makeState({ therapist });

        await state.load();

        expect(state.settingsView$.get().initials).toBe('MC');
        expect(state.profileView$.get().email).toBe('m@tiro.dev');
        expect(state.profileView$.get().language).toBe(display.getLanguageLabel('en'));
        expect(state.settingsView$.get().profileDetail).toBe(display.getProfileDetail('m@tiro.dev', 'en'));
    });

    it('leaves the profile empty without a therapist', async () => {
        const { state } = makeState({ therapist: undefined });

        await state.load();

        expect(state.settingsView$.get().initials).toBe('');
        expect(state.settingsView$.get().profileDetail).toBe('');
    });

    it('reads the master password alone from a keyfile without biometry slot', async () => {
        const { state } = makeState();

        await state.load();

        expect(state.isBiometricOn$.get()).toBe(false);
        expect(state.settingsView$.get().securityValue).toBe(display.getSecurityLabel(false));
    });

    it('reads Face ID from the keyfile biometry slot', async () => {
        const { state } = makeState({ keyfile: KEYFILE_WITH_BIOMETRY });

        await state.load();

        expect(state.isBiometricOn$.get()).toBe(true);
        expect(state.settingsView$.get().securityValue).toBe(display.getSecurityLabel(true));
    });

    it('reads no biometry without a keyfile on disk', async () => {
        const { state } = makeState({ hasKeyfile: false, keyfile: KEYFILE_WITH_BIOMETRY });

        await state.load();

        expect(state.isBiometricOn$.get()).toBe(false);
    });

    it('labels the storage total and its shares', async () => {
        const storageFootprint = new StorageFootprint(1_000_000, 2_000_000, 3_000_000);
        const { state } = makeState({ storageFootprint });

        await state.load();

        expect(state.storageView$.get().totalLabel).toBe(display.getSizeLabel(6_000_000));
        expect(state.storageView$.get().shares).toHaveLength(3);
    });

    it('logs a failed source and still loads the others', async () => {
        const therapist = new Therapist({ name: 'Marie Curie' });
        const { state, logger } = makeState({ therapist, storageFootprint: new Error('disk unreadable') });

        await state.load();

        expect(state.storageView$.get().totalLabel).toBe('');
        expect(state.settingsView$.get().initials).toBe('MC');
        expect(logger.warn).toHaveBeenCalledWith('[SettingsState] storage load failed', { message: 'disk unreadable' });
    });

    it('logs a failed therapist read', async () => {
        const { state, logger } = makeState();
        (state as unknown as { sources: { therapist: { findCurrent: jest.Mock } } }).sources.therapist.findCurrent.mockRejectedValue(
            new Error('locked'),
        );

        await state.load();

        expect(logger.warn).toHaveBeenCalledWith('[SettingsState] profile load failed', { message: 'locked' });
    });

    it('logs an unreadable keyfile', async () => {
        const { state, logger } = makeState();
        (state as unknown as { vaultKeys: { keyfile: { read: jest.Mock } } }).vaultKeys.keyfile.read.mockRejectedValue(
            new Error('invalid keyfile'),
        );

        await state.load();

        expect(state.settingsView$.get().securityValue).toBe('');
        expect(logger.warn).toHaveBeenCalledWith('[SettingsState] security load failed', { message: 'invalid keyfile' });
    });
});

describe('SettingsState navigation', () => {
    it('opens each settings page and goes back', () => {
        const { state, appRouter } = makeState();

        state.openProfile();
        state.openSecurity();
        state.openStorage();
        state.openProcessing();
        state.openVoice();
        state.openScenario();
        state.goBack();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.SETTINGS_PROFILE);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.SETTINGS_SECURITY);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.SETTINGS_STORAGE);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.SETTINGS_PROCESSING);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.SETTINGS_VOICE);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.SCENARIO_LOADER);
        expect((appRouter as unknown as { back: jest.Mock }).back).toHaveBeenCalledTimes(1);
    });

    it('hides the scenario entry until the scenario mode is enabled', () => {
        const { state } = makeState();

        expect(state.settingsView$.get().isScenarioEnabled).toBe(false);
    });
});

describe('SettingsState.registerAboutTap', () => {
    it('does not open the developer console before the fifth tap', () => {
        const { state, appRouter } = makeState();

        for (let tap = 1; tap < SettingsState.ABOUT_TAPS_TO_DEV_CONSOLE; tap += 1) {
            state.registerAboutTap();
        }

        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('opens the developer console on the fifth tap and starts counting again', () => {
        const { state, appRouter } = makeState();

        for (let tap = 0; tap < SettingsState.ABOUT_TAPS_TO_DEV_CONSOLE * 2; tap += 1) {
            state.registerAboutTap();
        }

        expect(appRouter.open).toHaveBeenCalledTimes(2);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.DEV_CONSOLE);
    });
});

describe('SettingsState.getProcessingLabel', () => {
    it('returns an empty label before the timing is loaded', () => {
        const { state } = makeState();

        expect(state.settingsView$.get().processingValue).toBe('');
    });

    it('labels the processing timing loaded from the therapist row', async () => {
        const therapist = new Therapist({ processingTiming: TranscriptionTiming.ChargingAtNight });
        const { state } = makeState({ therapist });
        await state.load();

        expect(state.settingsView$.get().processingValue).toBe(display.getProcessingLabel(TranscriptionTiming.ChargingAtNight));
    });
});

describe('SettingsState.processing', () => {
    it('loads the processing preferences from the therapist row', async () => {
        const therapist = new Therapist({
            processingTiming: TranscriptionTiming.Charging,
            isSummaryPrepared: false,
            isNotifyWhenReady: true,
        });
        const { state } = makeState({ therapist });

        await state.load();

        expect(state.processingTiming$.get()).toBe(TranscriptionTiming.Charging);
        expect(state.isSummaryPrepared$.get()).toBe(false);
        expect(state.isNotifyWhenReady$.get()).toBe(true);
    });

    it('falls back to asap on an unknown stored timing', async () => {
        const therapist = new Therapist({ processingTiming: 'someday' });
        const { state } = makeState({ therapist });

        await state.load();

        expect(state.processingTiming$.get()).toBe(TranscriptionTiming.AsSoonAsPossible);
    });

    it('saves the timing and re-modes the waiting items', async () => {
        const therapist = new Therapist({});
        const pending = { getStep: (): StepKey => StepKey.Vad, setExecutionMode: jest.fn() };
        const { state, queueItemRepository } = makeState({ therapist });
        (queueItemRepository.find as jest.Mock).mockResolvedValue([pending]);

        await state.saveTiming(TranscriptionTiming.ChargingAtNight);

        expect(therapist.getProcessingTiming()).toBe(TranscriptionTiming.ChargingAtNight);
        expect(state.processingTiming$.get()).toBe(TranscriptionTiming.ChargingAtNight);
        expect(pending.setExecutionMode).toHaveBeenCalledWith(ExecutionMode.OnCharge);
        expect(queueItemRepository.persistMany).toHaveBeenCalled();
    });

    it('saves the summary preference and drops the pending summary items when turning off', async () => {
        const therapist = new Therapist({});
        const summaryItem = { getStep: (): StepKey => StepKey.EncounterSummary, setExecutionMode: jest.fn() };
        const vadItem = { getStep: (): StepKey => StepKey.Vad, setExecutionMode: jest.fn() };
        const { state, queueItemRepository } = makeState({ therapist });
        (queueItemRepository.find as jest.Mock).mockResolvedValue([summaryItem, vadItem]);

        await state.saveSummaryPrepared(false);

        expect(therapist.getIsSummaryPrepared()).toBe(false);
        expect(state.isSummaryPrepared$.get()).toBe(false);
        expect(queueItemRepository.delete).toHaveBeenCalledWith(summaryItem);
        expect(queueItemRepository.delete).not.toHaveBeenCalledWith(vadItem);
    });

    it('saves the notify preference without scheduling anything', async () => {
        const therapist = new Therapist({});
        const { state } = makeState({ therapist });

        await state.saveNotifyWhenReady(true);

        expect(therapist.getIsNotifyWhenReady()).toBe(true);
        expect(state.isNotifyWhenReady$.get()).toBe(true);
    });

    it('enrolls the biometry slot from the RAM dbKey and switches the toggle on', async () => {
        const { state, keyfile, keyEncryption, biometricKeyVault } = makeState();
        keyfile.read
            .mockResolvedValueOnce(KEYFILE_WITHOUT_BIOMETRY)
            .mockResolvedValue(KEYFILE_WITH_BIOMETRY);

        await state.setBiometricEnabled(true);

        expect(biometricKeyVault.createWrappingKey).toHaveBeenCalledWith('scribe_biometry_1');
        expect(biometricKeyVault.wrap).toHaveBeenCalledWith('scribe_biometry_1', 'db-key', 'biometric title', 'biometric cancel');
        expect(keyEncryption.withBiometrySlot).toHaveBeenCalledWith(KEYFILE_WITHOUT_BIOMETRY, 'scribe_biometry_1', 'native-ciphertext');
        expect(keyfile.write).toHaveBeenCalledWith(KEYFILE_WITH_BIOMETRY);
        expect(state.isBiometricOn$.get()).toBe(true);
        expect(state.securityView$.get().error).toBeNull();
    });

    it('revokes the biometry slot and deletes the hardware key when switching off', async () => {
        const { state, keyfile, keyEncryption, biometricKeyVault } = makeState({ keyfile: KEYFILE_WITH_BIOMETRY });
        keyfile.read = jest.fn().mockResolvedValueOnce(KEYFILE_WITH_BIOMETRY).mockResolvedValue(KEYFILE_WITHOUT_BIOMETRY);

        await state.setBiometricEnabled(false);

        expect(keyEncryption.revokeBiometrySlot).toHaveBeenCalledWith(KEYFILE_WITH_BIOMETRY);
        expect(keyfile.write).toHaveBeenCalledWith(KEYFILE_WITHOUT_BIOMETRY);
        expect(biometricKeyVault.delete).toHaveBeenCalledWith('a');
        expect(state.isBiometricOn$.get()).toBe(false);
    });

    it('reports the failure and keeps the toggle off when enrollment fails', async () => {
        const { state, keyfile, biometricKeyVault } = makeState();
        biometricKeyVault.wrap = jest.fn().mockRejectedValue(new Error('no biometric hardware'));

        await state.setBiometricEnabled(true);

        expect(keyfile.write).not.toHaveBeenCalled();
        expect(biometricKeyVault.delete).toHaveBeenCalledWith('scribe_biometry_1');
        expect(state.securityView$.get().error).toBe('biometry toggle failed');
        expect(state.isBiometricOn$.get()).toBe(false);
    });
});
