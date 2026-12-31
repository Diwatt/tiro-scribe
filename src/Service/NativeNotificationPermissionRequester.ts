import type { NativeBackgroundExecution, NotificationPermissionResponse } from 'background-execution';
import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { Container } from '@/Core/Container';
import { NotificationPermissionAnswer } from './Value/NotificationPermissionAnswer';
import type { NotificationPermissionRequester } from './NotificationPermissionRequester';

/**
 * NativeNotificationPermissionRequester - the Android 13+ runtime permission to post
 * notifications: the onboarding asks it once through the system dialog,
 * served by the background-execution module whose notification it grants.
 * A refusal never blocks anything - the background service runs anyway,
 * only the progress notification stays hidden. Platforms without the
 * runtime dialog (iOS, Android 12) are never asked.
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
