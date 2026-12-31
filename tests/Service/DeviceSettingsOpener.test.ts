jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('expo-intent-launcher', () => ({
    ActivityAction: { WIFI_SETTINGS: 'android.settings.WIFI_SETTINGS' },
    startActivityAsync: jest.fn(async () => {}),
}));
jest.mock('react-native', () => ({
    Linking: {
        openSettings: jest.fn(),
        openURL: jest.fn(),
    },
    Platform: {
        get OS() {
            return mockPlatformOs;
        },
    },
}));

import { startActivityAsync } from 'expo-intent-launcher';
import { Linking } from 'react-native';
import type { AppLogger } from '@/Core/AppLogger';
import { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';

let mockPlatformOs = 'ios';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe('DeviceSettingsOpener', () => {
    beforeEach(() => {
        mockPlatformOs = 'ios';
        jest.clearAllMocks();
    });

    describe('open', () => {
        it('opens the app settings page', async () => {
            const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);

            await new DeviceSettingsOpener(makeLogger()).open();

            expect(openSettings).toHaveBeenCalledTimes(1);
        });

        it('logs a failed open without throwing', async () => {
            jest.spyOn(Linking, 'openSettings').mockRejectedValue(new Error('no settings'));
            const logger = makeLogger();

            await expect(new DeviceSettingsOpener(logger).open()).resolves.toBeUndefined();

            expect(logger.warn).toHaveBeenCalledWith('[DeviceSettingsOpener] open settings failed', {
                message: 'no settings',
            });
        });
    });

    describe('openWifiSettings', () => {
        it('opens the Wi-Fi page through the iOS deep link', async () => {
            const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

            await new DeviceSettingsOpener(makeLogger()).openWifiSettings();

            expect(openUrl).toHaveBeenCalledWith('App-Prefs:root=WIFI');
            expect(startActivityAsync).not.toHaveBeenCalled();
        });

        it('opens the Wi-Fi page through the Android intent', async () => {
            mockPlatformOs = 'android';

            await new DeviceSettingsOpener(makeLogger()).openWifiSettings();

            expect(startActivityAsync).toHaveBeenCalledWith('android.settings.WIFI_SETTINGS');
            expect(Linking.openURL).not.toHaveBeenCalled();
        });

        it('logs a failed open without throwing', async () => {
            jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no wifi page'));
            const logger = makeLogger();

            await expect(new DeviceSettingsOpener(logger).openWifiSettings()).resolves.toBeUndefined();

            expect(logger.warn).toHaveBeenCalledWith('[DeviceSettingsOpener] open Wi-Fi settings failed', {
                message: 'no wifi page',
            });
        });
    });
});
