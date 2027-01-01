import type { NativeBackgroundExecution, NotificationPermissionResponse } from 'background-execution';
import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { Container } from '@/Core/Container';
import { NotificationPermissionAnswer } from './Value/NotificationPermissionAnswer';
import type { NotificationPermissionRequester } from './NotificationPermissionRequester';

/**
 * NativeNotificationPermissionRequester - Android 13+ notification runtime permission,
 * asked once by onboarding. A refusal never blocks the background service; only the
 * progress notification stays hidden. Non-eligible platforms are never asked.
 */
export class NativeNotificationPermissionRequester implements NotificationPermissionRequester {
    /** Android 13 is the release where posting a notification became a runtime permission. */
    public static readonly ANDROID_RUNTIME_NOTIFICATION_API = 33;

    /** The platform never changes at runtime, so the eligibility is read once. */
    public readonly isEligible =
        Platform.OS === 'android' &&
        Number(Platform.Version) >= NativeNotificationPermissionRequester.ANDROID_RUNTIME_NOTIFICATION_API;

    public constructor(private readonly native: NativeBackgroundExecution) {}

    /** Opens the system dialog and answers with the user's decision.
     * Non-eligible platforms answer refused without opening anything. */
    public async request(): Promise<NotificationPermissionAnswer> {
        if (!this.isEligible) {
            return NotificationPermissionAnswer.Refused;
        }
        const response: NotificationPermissionResponse = await this.native.requestNotificationPermission();

        return response.granted ? NotificationPermissionAnswer.Granted : NotificationPermissionAnswer.Refused;
    }
}

Container.register(
    NativeNotificationPermissionRequester,
    () =>
        new NativeNotificationPermissionRequester(
            requireNativeModule<NativeBackgroundExecution>('BackgroundExecution'),
        ),
);
