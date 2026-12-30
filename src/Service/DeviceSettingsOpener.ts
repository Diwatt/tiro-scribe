import { Linking } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';

/** DeviceSettingsOpener - opens this app's system settings page, where a refused microphone can be re-enabled. */
export class DeviceSettingsOpener {
    public constructor(private readonly logger: AppLogger) {}

    public async open(): Promise<void> {
        try {
            await Linking.openSettings();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.warn('[DeviceSettingsOpener] open settings failed', { message });
        }
    }
}

Container.register(DeviceSettingsOpener, () => new DeviceSettingsOpener(Container.get(AppLogger)));
