import type { AppRouter } from '@/Core/AppRouter';
import { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';
import { Localization } from '@/Localization';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { VoiceSettingsPresenter } from '@/ViewModel/Settings/VoiceSettingsPresenter';
import { VoiceSettingsState } from '@/ViewModel/Settings/VoiceSettingsState';
import { VoiceCalibrationState } from '@/ViewModel/Onboarding/VoiceCalibrationState';
import { TherapistRepository } from '@/Repository/TherapistRepository';

const localization = new Localization();
const presenter = new VoiceSettingsPresenter(new SettingsFormatter(localization));
const appRouter = { back: jest.fn(), open: jest.fn() } as unknown as AppRouter;

const makeVoiceState = (
    isCalibrated: boolean,
    isAwaitingFarCapture = false,
    speakerModelProgress = 0,
): VoiceCalibrationState =>
    ({
        checkPermission: jest.fn().mockResolvedValue(undefined),
        ensureSpeakerModel: jest.fn().mockResolvedValue(undefined),
        calibrateVoice: jest.fn().mockResolvedValue(undefined),
        captureFarVoice: jest.fn().mockResolvedValue(undefined),
        requestPermission: jest.fn().mockResolvedValue(undefined),
        isCalibrated$: { get: jest.fn(() => isCalibrated) },
        isAwaitingFarCapture$: { get: jest.fn(() => isAwaitingFarCapture) },
        speakerModelProgress$: { get: jest.fn(() => speakerModelProgress) },
        error$: { get: jest.fn(() => undefined) },
        getCalibrationStatus: jest.fn(() => CalibrationStatus.Ready),
        isMicrophoneOnBluetooth: jest.fn(() => false),
        startMicrophoneRouteWatch: jest.fn(),
        stopMicrophoneRouteWatch: jest.fn(),
    }) as unknown as VoiceCalibrationState;

const makeRepository = (therapist: unknown): TherapistRepository =>
    ({
        findCurrent: jest.fn().mockResolvedValue(therapist),
        persist: jest.fn().mockResolvedValue(undefined),
    }) as unknown as TherapistRepository;

const ROW = { uuid: 'thera-1' };

describe('VoiceSettingsState', () => {
    it('prepare checks the permission, loads the current row and warms the speaker model', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);

        await state.prepare();

        expect(voice.checkPermission).toHaveBeenCalled();
        expect(repository.findCurrent).toHaveBeenCalled();
        expect(voice.ensureSpeakerModel).toHaveBeenCalled();
    });

    it('recalibrate calibrates the current row and persists it on success', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.recalibrate();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(ROW);
        expect(voice.captureFarVoice).not.toHaveBeenCalled();
        expect(repository.persist).toHaveBeenCalledWith(ROW);
    });

    it('captureFarVoice finishes the recalibration and persists the row', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.captureFarVoice();

        expect(voice.captureFarVoice).toHaveBeenCalledWith(ROW);
        expect(repository.persist).toHaveBeenCalledWith(ROW);
    });

    it('captureFarVoice never persists a failed far calibration', async () => {
        const voice = makeVoiceState(false);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.captureFarVoice();

        expect(voice.captureFarVoice).toHaveBeenCalledWith(ROW);
        expect(repository.persist).not.toHaveBeenCalled();
    });

    it('recalibrate passes null and never persists when no row exists', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(null);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.recalibrate();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(null);
        expect(repository.persist).not.toHaveBeenCalled();
    });

    it('recalibrate never persists a failed calibration', async () => {
        const voice = makeVoiceState(false);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.recalibrate();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(ROW);
        expect(repository.persist).not.toHaveBeenCalled();
    });

    it('start recalibrates the close capture while it does not await the far capture', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.start();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(ROW);
        expect(voice.captureFarVoice).not.toHaveBeenCalled();
        expect(repository.persist).toHaveBeenCalledWith(ROW);
    });

    it('start captures the far voice once the close capture awaits it', async () => {
        const voice = makeVoiceState(true, true);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);
        await state.prepare();

        await state.start();

        expect(voice.captureFarVoice).toHaveBeenCalledWith(ROW);
        expect(voice.calibrateVoice).not.toHaveBeenCalled();
    });

    it('publishes the view with the speaker model progress label and ratio', () => {
        const voice = makeVoiceState(true, false, 42);
        const state = new VoiceSettingsState(voice, makeRepository(ROW), appRouter, presenter);

        const view = state.view$.get();
        expect(view.status).toBe(CalibrationStatus.Ready);
        expect(view.speakerModelProgressLabel).toBe(presenter.getView(CalibrationStatus.Ready, 42, true, false, undefined).speakerModelProgressLabel);
        expect(view.speakerModelProgressRatio).toBeCloseTo(0.42);
        expect(view.isDone).toBe(true);
    });

    it('goes back on demand', () => {
        const voice = makeVoiceState(true);
        const state = new VoiceSettingsState(voice, makeRepository(ROW), appRouter, presenter);

        state.goBack();

        expect(appRouter.back).toHaveBeenCalled();
    });

    it('requestPermission forwards to the voice state', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new VoiceSettingsState(voice, repository, appRouter, presenter);

        await state.requestPermission();

        expect(voice.requestPermission).toHaveBeenCalledTimes(1);
    });
});
