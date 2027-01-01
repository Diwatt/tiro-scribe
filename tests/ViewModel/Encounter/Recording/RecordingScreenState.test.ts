jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    addBatteryStateListener: jest.fn(),
}));
jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));
jest.mock('expo-intent-launcher', () => ({
    ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
    openSettings: jest.fn(async () => {}),
}));

import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import type { Event } from '@/Core/Event';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import type { Clock } from '@/Pipeline';
import type { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';
import { AudioRecordingState } from '@/ViewModel/Encounter/Recording/AudioRecordingState';
import { RecordingScreenState } from '@/ViewModel/Encounter/Recording/RecordingScreenState';
import { ReadinessCollection } from '@/ViewModel/Encounter/Recording/Value/ReadinessCollection';
import type { RecordingReadiness } from '@/ViewModel/ModelCatalog/RecordingReadiness';
import type { VoiceLevelFormatter } from '@/ViewModel/Encounter/Recording/VoiceLevelFormatter';

const NOW_MS = new Date('2026-11-04T10:30:00Z').getTime();
const localization = new Localization();

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeState = (options: {
    isBlocked?: boolean;
    isSessionOpen?: boolean;
    isRecording?: boolean;
    isPaused?: boolean;
    isPermissionDenied?: boolean;
} = {}) => {
    const appRouter = { replace: jest.fn(), back: jest.fn(), open: jest.fn() };
    const audioRecording = {
        formattedDuration$: { get: jest.fn(() => '01:12') },
        isPaused$: { get: jest.fn(() => options.isPaused ?? false) },
        isRecording$: { get: jest.fn(() => options.isRecording ?? false) },
        isSessionOpen$: { get: jest.fn(() => options.isSessionOpen ?? false) },
        isPermissionDenied$: { get: jest.fn(() => options.isPermissionDenied ?? false) },
        voiceLevel$: { get: jest.fn(() => 0) },
        voiceMotion: {} as Event<number>,
        start: jest.fn().mockResolvedValue(undefined),
        stop: jest.fn().mockResolvedValue(undefined),
        pause: jest.fn().mockResolvedValue(undefined),
        resume: jest.fn().mockResolvedValue(undefined),
    };
    const recordingReadiness = { isRecordingBlocked: jest.fn(() => options.isBlocked ?? false) };
    const deviceSettingsOpener = { open: jest.fn().mockResolvedValue(undefined) };
    const clock = { now: () => NOW_MS, sleep: jest.fn() } as unknown as Clock;
    const state = new RecordingScreenState(
        makeLogger(),
        appRouter as unknown as AppRouter,
        audioRecording as unknown as AudioRecordingState,
        new ReadinessCollection(
            recordingReadiness as unknown as RecordingReadiness,
            deviceSettingsOpener as unknown as DeviceSettingsOpener,
        ),
        { getView: jest.fn() } as unknown as VoiceLevelFormatter,
        localization,
        clock,
    );

    return { state, appRouter, audioRecording, deviceSettingsOpener };
};

describe('RecordingScreenState.prepare', () => {
    it('stamps the start time of the capture', async () => {
        const { state } = makeState();

        await state.prepare(undefined, undefined);

        expect(state.startedAt$.get()).toBe(
            new Date(NOW_MS).toLocaleTimeString(localization.getLocale(), { hour: '2-digit', minute: '2-digit' }),
        );
    });

    it('sends the screen to the models page while the recording is blocked', async () => {
        const { state, appRouter, audioRecording } = makeState({ isBlocked: true });

        await state.prepare('true', undefined);

        expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.MODELS);
        expect(audioRecording.start).not.toHaveBeenCalled();
    });

    it('auto-starts the capture with the chosen patient', async () => {
        const { state, audioRecording } = makeState();

        await state.prepare('true', 'patient-1');

        expect(audioRecording.start).toHaveBeenCalledWith('patient-1');
    });

    it('auto-starts without a patient when the param is empty', async () => {
        const { state, audioRecording } = makeState();

        await state.prepare('true', '');

        expect(audioRecording.start).toHaveBeenCalledWith(undefined);
    });

    it('never starts without the auto-start param', async () => {
        const { state, audioRecording } = makeState();

        await state.prepare(undefined, 'patient-1');

        expect(audioRecording.start).not.toHaveBeenCalled();
    });

    it('never starts over a live recording session', async () => {
        const { state, audioRecording } = makeState({ isRecording: true });

        await state.prepare('true', undefined);

        expect(audioRecording.start).not.toHaveBeenCalled();
    });

    it('never starts over a paused session', async () => {
        const { state, audioRecording } = makeState({ isPaused: true });

        await state.prepare('true', undefined);

        expect(audioRecording.start).not.toHaveBeenCalled();
    });
});

describe('RecordingScreenState.togglePause', () => {
    it('resumes a paused capture', async () => {
        const { state, audioRecording } = makeState({ isPaused: true });

        await state.togglePause();

        expect(audioRecording.resume).toHaveBeenCalledTimes(1);
        expect(audioRecording.pause).not.toHaveBeenCalled();
    });

    it('pauses a running capture', async () => {
        const { state, audioRecording } = makeState({ isRecording: true });

        await state.togglePause();

        expect(audioRecording.pause).toHaveBeenCalledTimes(1);
    });

    it('does nothing while no session is running', async () => {
        const { state, audioRecording } = makeState();

        await state.togglePause();

        expect(audioRecording.pause).not.toHaveBeenCalled();
        expect(audioRecording.resume).not.toHaveBeenCalled();
    });
});

describe('RecordingScreenState.stop', () => {
    it('ends the capture and opens the saved screen with its duration and time range', async () => {
        const { state, appRouter, audioRecording } = makeState();
        await state.prepare(undefined, undefined);

        await state.stop();

        expect(audioRecording.stop).toHaveBeenCalledTimes(1);
        expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.ENCOUNTER_SAVED, {
            duration: '01:12',
            range: `${state.startedAt$.get()} → ${state.startedAt$.get()}`,
        });
    });
});

describe('RecordingScreenState.closeIfSessionOpen', () => {
    it('stops a capture whose screen was dismissed', async () => {
        const { state, audioRecording } = makeState({ isSessionOpen: true });

        await state.closeIfSessionOpen();

        expect(audioRecording.stop).toHaveBeenCalledTimes(1);
    });

    it('leaves a closed session alone', async () => {
        const { state, audioRecording } = makeState({ isSessionOpen: false });

        await state.closeIfSessionOpen();

        expect(audioRecording.stop).not.toHaveBeenCalled();
    });
});

describe('RecordingScreenState.openDeviceSettings', () => {
    it('opens the device settings through the opener', async () => {
        const { state, deviceSettingsOpener } = makeState();

        await state.openDeviceSettings();

        expect(deviceSettingsOpener.open).toHaveBeenCalledTimes(1);
    });
});
