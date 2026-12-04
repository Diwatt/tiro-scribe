jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { Therapist } from '@/Entity';
import { Localization } from '@/Localization';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { SettingsDisplay } from '@/Screen/Display/SettingsDisplay';
import type { DatabaseKeyfileStore } from '@/Security';
import { StorageFootprint } from '@/Service/StorageFootprint';
import type { StorageFootprintReader } from '@/Service/StorageFootprintReader';
import { SettingsState } from '@/State/SettingsState';

const display = new SettingsDisplay(new Localization());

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
    const appRouter = { push: jest.fn() } as unknown as AppRouter;
    const storageFootprint = sources.storageFootprint ?? new StorageFootprint(1_000_000, 2_000_000, 3_000_000);
    const state = new SettingsState(
        { findCurrent: jest.fn().mockResolvedValue(sources.therapist) } as unknown as TherapistRepository,
        {
            exists: jest.fn().mockResolvedValue(sources.hasKeyfile ?? true),
            read: jest.fn().mockResolvedValue(sources.keyfile ?? KEYFILE_WITHOUT_BIOMETRY),
        } as unknown as DatabaseKeyfileStore,
        {
            measure:
                storageFootprint instanceof Error
                    ? jest.fn().mockRejectedValue(storageFootprint)
                    : jest.fn().mockResolvedValue(storageFootprint),
        } as unknown as StorageFootprintReader,
        display,
        appRouter,
        logger,
    );

    return { state, appRouter, logger };
};

describe('SettingsState.load', () => {
    it('reads the profile from the therapist row', async () => {
        const therapist = new Therapist({ name: 'Marie Curie', email: 'm@tiro.dev', defaultLanguageTag: 'en' });
        const { state } = makeState({ therapist });

        await state.load();

        expect(state.initials.get()).toBe('MC');
        expect(state.email.get()).toBe('m@tiro.dev');
        expect(state.languageLabel.get()).toBe(display.getLanguageLabelOf('en'));
        expect(state.profileDetail.get()).toBe(display.getProfileDetailOf('m@tiro.dev', 'en'));
    });

    it('leaves the profile empty without a therapist', async () => {
        const { state } = makeState({ therapist: undefined });

        await state.load();

        expect(state.initials.get()).toBe('');
        expect(state.profileDetail.get()).toBe('');
    });

    it('reads the master password alone from a keyfile without biometry slot', async () => {
        const { state } = makeState();

        await state.load();

        expect(state.isBiometricOn.get()).toBe(false);
        expect(state.securityValue.get()).toBe(display.getSecurityLabelOf(false));
    });

    it('reads Face ID from the keyfile biometry slot', async () => {
        const { state } = makeState({ keyfile: KEYFILE_WITH_BIOMETRY });

        await state.load();

        expect(state.isBiometricOn.get()).toBe(true);
        expect(state.securityValue.get()).toBe(display.getSecurityLabelOf(true));
    });

    it('reads no biometry without a keyfile on disk', async () => {
        const { state } = makeState({ hasKeyfile: false, keyfile: KEYFILE_WITH_BIOMETRY });

        await state.load();

        expect(state.isBiometricOn.get()).toBe(false);
    });

    it('labels the storage total and its shares', async () => {
        const storageFootprint = new StorageFootprint(1_000_000, 2_000_000, 3_000_000);
        const { state } = makeState({ storageFootprint });

        await state.load();

        expect(state.storageValue.get()).toBe(display.getSizeLabelOf(6_000_000));
        expect(state.storageShares.get()).toHaveLength(3);
    });

    it('logs a failed source and still loads the others', async () => {
        const therapist = new Therapist({ name: 'Marie Curie' });
        const { state, logger } = makeState({ therapist, storageFootprint: new Error('disk unreadable') });

        await state.load();

        expect(state.storageValue.get()).toBe('');
        expect(state.initials.get()).toBe('MC');
        expect(logger.warn).toHaveBeenCalledWith('[SettingsState] storage load failed', { message: 'disk unreadable' });
    });

    it('logs a failed therapist read', async () => {
        const { state, logger } = makeState();
        (state as unknown as { therapistRepository: { findCurrent: jest.Mock } }).therapistRepository.findCurrent.mockRejectedValue(
            new Error('locked'),
        );

        await state.load();

        expect(logger.warn).toHaveBeenCalledWith('[SettingsState] profile load failed', { message: 'locked' });
    });

    it('logs an unreadable keyfile', async () => {
        const { state, logger } = makeState();
        (state as unknown as { databaseKeyfile: { read: jest.Mock } }).databaseKeyfile.read.mockRejectedValue(
            new Error('invalid keyfile'),
        );

        await state.load();

        expect(state.securityValue.get()).toBe('');
        expect(logger.warn).toHaveBeenCalledWith('[SettingsState] security load failed', { message: 'invalid keyfile' });
    });
});

describe('SettingsState.registerAboutTap', () => {
    it('does not open the developer console before the fifth tap', () => {
        const { state, appRouter } = makeState();

        for (let tap = 1; tap < SettingsState.ABOUT_TAPS_TO_DEV_CONSOLE; tap += 1) {
            state.registerAboutTap();
        }

        expect(appRouter.push).not.toHaveBeenCalled();
    });

    it('opens the developer console on the fifth tap and starts counting again', () => {
        const { state, appRouter } = makeState();

        for (let tap = 0; tap < SettingsState.ABOUT_TAPS_TO_DEV_CONSOLE * 2; tap += 1) {
            state.registerAboutTap();
        }

        expect(appRouter.push).toHaveBeenCalledTimes(2);
        expect(appRouter.push).toHaveBeenCalledWith(SettingsState.DEV_CONSOLE_PATH);
    });
});
