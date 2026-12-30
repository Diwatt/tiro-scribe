
jest.mock('@legendapp/state', () => jest.requireActual('../../stubs/LegendAppStateStub'));

// prevent native/expo modules from being bundled during unit tests
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-modules-core', () => ({
    ...jest.requireActual('expo-modules-core'),
    requireNativeModule: () => mockBackgroundExecutionModule,
}));

const mockBackgroundExecutionModule = {
    requestNotificationPermission: jest.fn(async () => ({ granted: false })),
} as unknown as import('background-execution').NativeBackgroundExecution;

import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity/Therapist';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { Localization } from '@/Localization';
import { ActivityStatus } from '@/Entity';
import { GlobalActivityStatus } from '@/ViewModel/Activity/GlobalActivityStatus';
import { OnboardingState } from '@/ViewModel/Onboarding/OnboardingState';
import { OnboardingStep } from '@/ViewModel/Onboarding/OnboardingStep';

describe('OnboardingState', () => {
    beforeEach(() => {
        // replace downloader with a lightweight fake so ensureSpeakerModel()
        // always enters its download branch (never hits config/artifact storage)
        Container.register(Downloader, () => {
            return {
                getLocalPath: (_capability: string) => undefined,
                download: jest.fn(),
            } as unknown as Downloader;
        });

        jest.useFakeTimers();
        Container.get(GlobalActivityStatus).reset();

        // ensure we start with a fresh state
        Container.get(OnboardingState).reset();

        // stub downloader behaviour; simulate downloading then completion (the
        // stub satisfies the whole ModelDownload contract, cancel included)
        jest.spyOn(Container.get(Downloader), 'download').mockResolvedValue({
            state$: { onChange: (cb: any) => {
                // transition to completed shortly after
                setTimeout(() => cb({ value: DownloadState.Completed }), 100);
            }},
            progress$: { onChange: (_: any) => (): void => {} },
            getState: (): DownloadState => DownloadState.Downloading,
            getError: (): undefined => undefined,
            isDownloading: (): boolean => true,
            cancel: jest.fn(),
        } as any);

        Container.get(Localization).getTranslationFunctions('en');
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('starts the speaker-model download when entering the voice step', async () => {
        const state = Container.get(OnboardingState);

        state.goToStep(OnboardingStep.Voice);
        // let the microtasks queued by ensureSpeakerModel() run before asserting
        await Promise.resolve();
        await Promise.resolve();

        expect(state.voice.isSpeakerModelDownloading$.get()).toBe(true);
        expect(Container.get(GlobalActivityStatus).getStatus()).toBe(ActivityStatus.Pending);
    });

    it('checks the microphone permission when entering the voice step', () => {
        const state = Container.get(OnboardingState);
        const checkPermission = jest.spyOn(state.voice, 'checkPermission').mockResolvedValue(undefined);

        state.goToStep(OnboardingStep.Voice);

        expect(checkPermission).toHaveBeenCalledTimes(1);
    });

    it('checks the microphone permission when the account is created', () => {
        const state = Container.get(OnboardingState);
        const checkPermission = jest.spyOn(state.voice, 'checkPermission').mockResolvedValue(undefined);
        const result = { therapist: {} as unknown as Therapist, recoveryCode: 'recovery-code', password: 'password' };

        state.handleAccountSuccess(result);

        expect(state.step$.get()).toBe(OnboardingStep.Voice);
        expect(checkPermission).toHaveBeenCalledTimes(1);
    });

    it('marks the speaker model ready when the download completes', async () => {
        const state = Container.get(OnboardingState);

        state.goToStep(OnboardingStep.Voice);
        await Promise.resolve();
        await Promise.resolve();

        // fire the simulated download completion
        jest.advanceTimersByTime(100);
        await jest.runAllTimersAsync();

        expect(state.voice.isSpeakerModelDownloading$.get()).toBe(false);
        expect(state.voice.isSpeakerModelReady$.get()).toBe(true);
    });

    it('calibrateVoice does not start calibration while the model is downloading', async () => {
        const state = Container.get(OnboardingState);

        state.goToStep(OnboardingStep.Voice);
        await Promise.resolve();
        await Promise.resolve();
        expect(state.voice.isSpeakerModelDownloading$.get()).toBe(true);

        await state.voice.calibrateVoice(null);

        expect(state.voice.isBusy$.get()).toBe(false);
        expect(state.voice.error$.get()).toBeUndefined();
    });

    it('calibrateVoice does not trigger the speaker model download', async () => {
        const state = Container.get(OnboardingState);
        const ensureSpeakerModel = jest.spyOn(state.voice, 'ensureSpeakerModel');
        // allow calibration to proceed (downloading flag off, permission granted)
        state.voice.isSpeakerModelDownloading$.set(false);
        state.voice.hasPermission$.set(true);

        await state.voice.calibrateVoice(null);

        expect(ensureSpeakerModel).not.toHaveBeenCalled();
    });

    it('calibrateVoice sets the localized error message when calibration fails', async () => {
        const state = Container.get(OnboardingState);
        // allow calibration to proceed; no pending therapist makes it fail
        state.voice.isSpeakerModelDownloading$.set(false);
        state.voice.hasPermission$.set(true);

        await state.voice.calibrateVoice(null);

        const ll = Container.get(Localization).getLL();
        expect(state.error$.get()).toBe(ll.onboarding.errorVoiceCalibration());
    });

    it('runAsyncAction toggles the busy flag around the action', async () => {
        const state = Container.get(OnboardingState);

        await state.voice['runAsyncAction'](async () => {
            expect(state.voice.isBusy$.get()).toBe(true);
        });

        expect(state.voice.isBusy$.get()).toBe(false);
    });

    it('numbers the visible wizard steps in order', () => {
        expect(OnboardingState.getStepPosition(OnboardingStep.Account)).toBe(1);
        expect(OnboardingState.getStepPosition(OnboardingStep.Voice)).toBe(2);
        expect(OnboardingState.getStepPosition(OnboardingStep.Recovery)).toBe(3);
    });

    it('falls back to the first position for a step the wizard hides', () => {
        expect(OnboardingState.getStepPosition(OnboardingStep.Profile)).toBe(1);
    });

    it('hides the profile step from the wizard', () => {
        expect(OnboardingState.VISIBLE_STEPS).toHaveLength(3);
        expect(OnboardingState.VISIBLE_STEPS).not.toContain(OnboardingStep.Profile);
    });

    it('opens the recovery step after a successful calibration', () => {
        const state = Container.get(OnboardingState);
        state.reset();

        const handler = (state.voice as unknown as { onCalibrationSuccess?: () => void }).onCalibrationSuccess;
        expect(typeof handler).toBe('function');
        handler?.();

        expect(state.step$.get()).toBe(OnboardingStep.Recovery);
    });
});
