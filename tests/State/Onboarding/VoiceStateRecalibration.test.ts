jest.mock('@legendapp/state', () => jest.requireActual('../../stubs/LegendAppStateStub'));

jest.mock('@/Core/Container', () => ({
    Container: { get: jest.fn(), register: jest.fn() },
}));

import { CalibrationStatus } from '@/State/Onboarding/CalibrationStatus';
import { VoiceState } from '@/State/Onboarding/VoiceState';
import type { PendingTherapistProvider } from '@/State/Onboarding/OnboardingStep';
import { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { GlobalActivityStatus } from '@/State/GlobalActivityStatus';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import { AppConfig } from '@/Core/AppConfig';
import { VoiceCalibrator } from '@/InferenceModel/SpeakerRecognition/VoiceCalibrator';
import { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import { Therapist } from '@/Entity';

const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
const mockLocalization = {
    getLL: jest.fn(() => ({
        onboarding: { errorVoiceCalibration: () => 'fallback calibration failure' },
        download: {
            speakerModel: () => 'Speaker model',
            speakerModelSuccess: () => 'Speaker model ready',
            speakerModelError: () => 'Speaker model failed',
        },
    })),
} as unknown as Localization;
const mockDownloader = {} as unknown as Downloader;
const mockGlobalActivity = { setStatus: jest.fn() } as unknown as GlobalActivityStatus;
const mockMasterKeyVault = { load: jest.fn().mockResolvedValue('master-key') } as unknown as MasterKeyVault;
const mockAppConfig = { voiceCalibrationDurationMs: 5000 } as unknown as AppConfig;
const mockCalibrator = {
    captureVoiceSample: jest.fn().mockResolvedValue(new Float32Array(16)),
    generateBiocode: jest.fn().mockResolvedValue({ getVector: () => [0.9, 0.1] } as unknown as Biocode),
} as unknown as VoiceCalibrator;

const makeTherapist = (): Therapist => new Therapist({ uuid: 'thera-1' });

describe('VoiceState recalibration seams', () => {
    let voiceState: VoiceState;
    let therapist: Therapist;
    let pendingProvider: PendingTherapistProvider;
    const persist = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        therapist = makeTherapist();
        pendingProvider = { getPendingTherapist: () => therapist };
        voiceState = new VoiceState(
            mockLogger,
            mockLocalization,
            mockDownloader,
            mockGlobalActivity,
            mockMasterKeyVault,
            mockAppConfig,
            mockCalibrator,
        );
        voiceState.setPendingTherapistProvider(pendingProvider);
        voiceState.setCalibrationPersistence(async (therapist) => {
            await persist(therapist);
        });
        voiceState.hasPermission.set(true);
    });

    it('the persistence seam saves the calibrated row', async () => {
        await voiceState.calibrateVoice();

        expect(persist).toHaveBeenCalledWith(therapist);
        expect(therapist.getBiocode()).toEqual([0.9, 0.1]);
        expect(voiceState.isCalibrated.get()).toBe(true);
        expect(voiceState.error.get()).toBeUndefined();
    });

    it('without a persistence seam the biocode only lands on the therapist', async () => {
        voiceState.setCalibrationPersistence(null);

        await voiceState.calibrateVoice();

        expect(therapist.getBiocode()).toEqual([0.9, 0.1]);
        expect(persist).not.toHaveBeenCalled();
        expect(voiceState.isCalibrated.get()).toBe(true);
    });

    it('isCalibrated clears while a second calibration is in flight', async () => {
        let releaseCapture: (() => void) | null = null;
        const captureGate: { release: (() => void) | null } = { release: null };
        mockCalibrator.captureVoiceSample = jest.fn(
            () =>
                new Promise<Float32Array>((resolve) => {
                    captureGate.release = () => resolve(new Float32Array(16));
                }),
        ) as unknown as typeof mockCalibrator.captureVoiceSample;

        const first = voiceState.calibrateVoice();
        await tick();
        captureGate.release?.();
        await first;
        expect(voiceState.isCalibrated.get()).toBe(true);

        const second = voiceState.calibrateVoice();
        await tick();
        expect(voiceState.isCalibrated.get()).toBe(false);

        captureGate.release?.();
        await second;
        expect(voiceState.isCalibrated.get()).toBe(true);
    });

    it('a missing calibration target reports the fallback wording', async () => {
        voiceState.setPendingTherapistProvider({ getPendingTherapist: () => null });

        await voiceState.calibrateVoice();

        expect(voiceState.error.get()).toBe('fallback calibration failure');
        expect(voiceState.isCalibrated.get()).toBe(false);
        expect(persist).not.toHaveBeenCalled();
    });

    describe('getCalibrationStatus', () => {
        it('a running speaker model download wins over the other inputs', () => {
            voiceState.hasPermission.set(false);
            voiceState.isSpeakerModelDownloading.set(true);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Downloading);
        });

        it('a missing microphone permission asks for it', () => {
            voiceState.hasPermission.set(false);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.NeedsPermission);
        });

        it('an idle permitted state is ready to start', () => {
            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Ready);
        });

        it('a busy recording phase shows the recording status', () => {
            voiceState.isBusy.set(true);
            voiceState.calibrationPhase.set('recording');

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Recording);
        });

        it('any other busy phase shows the processing status', () => {
            voiceState.isBusy.set(true);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Processing);
        });
    });
});

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};
