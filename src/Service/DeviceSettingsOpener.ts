import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';

/**
 * DeviceSettingsOpener - opens the system settings pages the app hands the
 * user over to: this app's own page (a refused microphone) or the Wi-Fi page
 * (a download waiting for an unmetered connection).
 */
export class DeviceSettingsOpener {
    public constructor(private readonly logger: AppLogger) {}

    /** Opens this app's settings page, where a refused permission can be re-enabled. */
    public async open(): Promise<void> {
        try {
            await Linking.openSettings();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.warn('[DeviceSettingsOpener] open settings failed', { message });
        }
    }

    /** Opens the system Wi-Fi page: the iOS deep link, or the Android intent. */
    public async openWifiSettings(): Promise<void> {
        try {
            if (Platform.OS === 'ios') {
                await Linking.openURL('App-Prefs:root=WIFI');

                return;
            }
            await startActivityAsync(ActivityAction.WIFI_SETTINGS);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.warn('[DeviceSettingsOpener] open Wi-Fi settings failed', { message });
        }
    }
}

Container.register(DeviceSettingsOpener, () => new DeviceSettingsOpener(Container.get(AppLogger)));
