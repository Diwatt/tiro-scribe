jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { Linking } from 'react-native';
import type { AppLogger } from '@/Core/AppLogger';
import { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe('DeviceSettingsOpener.open', () => {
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
