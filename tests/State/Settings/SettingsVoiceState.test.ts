import { SettingsVoiceState } from '@/State/Settings/SettingsVoiceState';
import { VoiceState } from '@/State/Onboarding/VoiceState';
import { TherapistRepository } from '@/Repository/TherapistRepository';

const makeVoiceState = (isCalibrated: boolean): VoiceState =>
    ({
        checkPermission: jest.fn().mockResolvedValue(undefined),
        ensureSpeakerModel: jest.fn().mockResolvedValue(undefined),
        calibrateVoice: jest.fn().mockResolvedValue(undefined),
        captureFarVoice: jest.fn().mockResolvedValue(undefined),
        isCalibrated: { get: jest.fn(() => isCalibrated) },
    }) as unknown as VoiceState;

const makeRepository = (therapist: unknown): TherapistRepository =>
    ({
        findCurrent: jest.fn().mockResolvedValue(therapist),
        persist: jest.fn().mockResolvedValue(undefined),
    }) as unknown as TherapistRepository;

const ROW = { uuid: 'thera-1' };

describe('SettingsVoiceState', () => {
    it('prepare checks the permission, loads the current row and warms the speaker model', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new SettingsVoiceState(voice, repository);

        await state.prepare();

        expect(voice.checkPermission).toHaveBeenCalled();
        expect(repository.findCurrent).toHaveBeenCalled();
        expect(voice.ensureSpeakerModel).toHaveBeenCalled();
    });

    it('recalibrate calibrates the current row and persists it on success', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new SettingsVoiceState(voice, repository);
        await state.prepare();

        await state.recalibrate();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(ROW);
        expect(voice.captureFarVoice).not.toHaveBeenCalled();
        expect(repository.persist).toHaveBeenCalledWith(ROW);
    });

    it('captureFarVoice finishes the recalibration and persists the row', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(ROW);
        const state = new SettingsVoiceState(voice, repository);
        await state.prepare();

        await state.captureFarVoice();

        expect(voice.captureFarVoice).toHaveBeenCalledWith(ROW);
        expect(repository.persist).toHaveBeenCalledWith(ROW);
    });

    it('captureFarVoice never persists a failed far calibration', async () => {
        const voice = makeVoiceState(false);
        const repository = makeRepository(ROW);
        const state = new SettingsVoiceState(voice, repository);
        await state.prepare();

        await state.captureFarVoice();

        expect(voice.captureFarVoice).toHaveBeenCalledWith(ROW);
        expect(repository.persist).not.toHaveBeenCalled();
    });

    it('recalibrate passes null and never persists when no row exists', async () => {
        const voice = makeVoiceState(true);
        const repository = makeRepository(null);
        const state = new SettingsVoiceState(voice, repository);
        await state.prepare();

        await state.recalibrate();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(null);
        expect(repository.persist).not.toHaveBeenCalled();
    });

    it('recalibrate never persists a failed calibration', async () => {
        const voice = makeVoiceState(false);
        const repository = makeRepository(ROW);
        const state = new SettingsVoiceState(voice, repository);
        await state.prepare();

        await state.recalibrate();

        expect(voice.calibrateVoice).toHaveBeenCalledWith(ROW);
        expect(repository.persist).not.toHaveBeenCalled();
    });
});
