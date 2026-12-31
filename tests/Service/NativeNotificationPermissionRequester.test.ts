jest.mock('expo-modules-core', () => ({
    requireNativeModule: () => mockNativeModule,
}));

jest.mock('react-native', () => ({
    Platform: {
        get OS() {
            return mockPlatformOs;
        },
        get Version() {
            return mockPlatformVersion;
        },
    },
}));

import { NativeNotificationPermissionRequester } from '@/Service/NativeNotificationPermissionRequester';
import { NotificationPermissionAnswer } from '@/Service/Value/NotificationPermissionAnswer';
import type { NativeBackgroundExecution } from 'background-execution';

let mockPlatformOs = 'android';
let mockPlatformVersion = 33;
let mockRequestPermission = jest.fn();
const mockNativeModule = {
    requestNotificationPermission: () => mockRequestPermission(),
} as unknown as NativeBackgroundExecution;

describe('NativeNotificationPermissionRequester', () => {
    beforeEach(() => {
        mockPlatformOs = 'android';
        mockPlatformVersion = 33;
        mockRequestPermission.mockReset();
    });

    it('is eligible on Android 13 and newer', () => {
        mockPlatformVersion = 33;
        expect(new NativeNotificationPermissionRequester(mockNativeModule).isEligible).toBe(true);

        mockPlatformVersion = 36;
        expect(new NativeNotificationPermissionRequester(mockNativeModule).isEligible).toBe(true);
    });

    it('is not eligible on Android 12', () => {
        mockPlatformVersion = 32;
        expect(new NativeNotificationPermissionRequester(mockNativeModule).isEligible).toBe(false);
    });

    it('is not eligible on iOS', () => {
        mockPlatformOs = 'ios';
        mockPlatformVersion = 26;
        expect(new NativeNotificationPermissionRequester(mockNativeModule).isEligible).toBe(false);
    });

    it('requests POST_NOTIFICATIONS and answers granted on Android 13+', async () => {
        mockRequestPermission.mockResolvedValue({ granted: true });

        const answer = await new NativeNotificationPermissionRequester(mockNativeModule).request();

        expect(mockRequestPermission).toHaveBeenCalledTimes(1);
        expect(answer).toBe(NotificationPermissionAnswer.Granted);
    });

    it('answers a refused dialog', async () => {
        mockRequestPermission.mockResolvedValue({ granted: false });

        const answer = await new NativeNotificationPermissionRequester(mockNativeModule).request();

        expect(answer).toBe(NotificationPermissionAnswer.Refused);
    });

    it('answers never-ask-again as refused', async () => {
        mockRequestPermission.mockResolvedValue({ granted: false, status: 'never_ask_again' });

        const answer = await new NativeNotificationPermissionRequester(mockNativeModule).request();

        expect(answer).toBe(NotificationPermissionAnswer.Refused);
    });

    it('never opens the dialog on Android 12', async () => {
        mockPlatformVersion = 32;

        const answer = await new NativeNotificationPermissionRequester(mockNativeModule).request();

        expect(mockRequestPermission).not.toHaveBeenCalled();
        expect(answer).toBe(NotificationPermissionAnswer.Refused);
    });

    it('never opens the dialog on iOS', async () => {
        mockPlatformOs = 'ios';
        mockPlatformVersion = 26;

        const answer = await new NativeNotificationPermissionRequester(mockNativeModule).request();

        expect(mockRequestPermission).not.toHaveBeenCalled();
        expect(answer).toBe(NotificationPermissionAnswer.Refused);
    });
});
