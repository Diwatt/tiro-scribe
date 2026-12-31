jest.mock('@legendapp/state', () => jest.requireActual('../../stubs/LegendAppStateStub'));

import { VoiceCalibrationState } from '@/ViewModel/Onboarding/VoiceCalibrationState';
import { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import type { SpeakerModelPreparer } from '@/ViewModel/Onboarding/SpeakerModelPreparer';
import { AppConfig } from '@/Core/AppConfig';
import { VoiceCalibrator } from '@/Service/VoiceCalibrator';
import { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import { ReferenceDistance } from '@/InferenceModel/SpeakerRecognition/ReferenceDistance';
import { MicrophoneRouteKind } from '@/Service/MicrophoneRouteReader';
import type { MicrophoneRouteReader } from '@/Service/MicrophoneRouteReader';
import { Therapist } from '@/Entity';

jest.mock('@/Core/Container', () => ({
    Container: { get: jest.fn(), register: jest.fn() },
}));
jest.mock('react-native-device-info', () => ({
    isBluetoothHeadphonesConnectedSync: jest.fn(),
    isWiredHeadphonesConnectedSync: jest.fn(),
}));

describe('VoiceCalibrationState', () => {
    let voiceState: VoiceCalibrationState;
    const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger;
    const mockLocalization = {
        getLL: jest.fn(() => ({
            onboarding: { errorVoiceCalibration: () => 'err' },
            download: {
                speakerModel: () => 'Speaker model',
                speakerModelSuccess: () => 'Speaker model ready',
                speakerModelError: () => 'Speaker model failed',
            },
        })),
    } as unknown as Localization;
    const mockSpeakerModelPreparer = {
        prepare: jest.fn().mockResolvedValue(undefined),
        cancel: jest.fn(),
    } as unknown as SpeakerModelPreparer;
    const mockAppConfig = { voiceCalibrationDurationMs: 5000 } as unknown as AppConfig;
    const mockCalibrator = {
        captureVoiceSample: jest.fn<Promise<Float32Array>, []>(),
        generateBiocode: jest.fn<Promise<Biocode>, [Float32Array]>(),
    } as unknown as VoiceCalibrator;
    const mockMicrophoneRouteReader = {
        read: jest.fn(() => MicrophoneRouteKind.BuiltIn),
    } as unknown as MicrophoneRouteReader;

    let therapist: Therapist;

    const createTherapist = (): Therapist => new Therapist({ uuid: 'thera-1' });

    beforeEach(() => {
        jest.clearAllMocks();
        therapist = createTherapist();
        voiceState = new VoiceCalibrationState(
            mockLogger,
            mockLocalization,
            mockSpeakerModelPreparer,
            mockAppConfig,
            mockCalibrator,
            mockMicrophoneRouteReader,
        );
        // make sure download flag is false so calibration will proceed
        if (typeof voiceState.isSpeakerModelDownloading$?.set === 'function') {
            voiceState.isSpeakerModelDownloading$.set(false);
        }
    });

    it('sets error message if calibrator throws', async () => {
        mockCalibrator.captureVoiceSample = jest.fn().mockRejectedValue(new Error('oops')) as any;

        // spy on observable so we can see what gets written
        const errorSpy = jest.spyOn(voiceState.error$, 'set');

        // grant permission so the method proceeds past the guard
        voiceState.hasPermission$.set(true);

        await voiceState.calibrateVoice(therapist);
        // ensure any observable notifications or timer callbacks propagate
        await new Promise((resolve) => setImmediate(resolve));

        expect(mockCalibrator.captureVoiceSample).toHaveBeenCalled();
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[VoiceCalibrationState] calibrateVoice failed',
            expect.objectContaining({ error: expect.anything(), message: expect.any(String) }),
        );

        // make sure the error setter was invoked and record its argument
        expect(errorSpy).toHaveBeenCalled();
        const calledWith = errorSpy.mock.calls[errorSpy.mock.calls.length - 1][0];
        const ll = mockLocalization.getLL();
        expect(calledWith).toBe(ll.onboarding.errorVoiceCalibration());
        // we don't assert on `error.get()` because the observable stub does not
        // always reflect changes synchronously; verifying the setter call is
        // sufficient to exercise the error path.
    });

    describe('Permission Gate', () => {
        const { SecureRecorder } = require('secure-recorder');

        beforeEach(() => {
            jest.clearAllMocks();
            // Reset permission state
            if (typeof voiceState.hasPermission$?.set === 'function') {
                voiceState.hasPermission$.set(false);
            }
            if (typeof voiceState.isSpeakerModelDownloading$?.set === 'function') {
                voiceState.isSpeakerModelDownloading$.set(false);
            }
        });

        it('checkPermission sets hasPermission to true when granted', async () => {
            jest.spyOn(SecureRecorder, 'hasPermission').mockResolvedValue(true);

            await voiceState.checkPermission();

            expect(SecureRecorder.hasPermission).toHaveBeenCalled();
            expect(voiceState.hasPermission$.get()).toBe(true);
        });

        it('checkPermission sets hasPermission to false when denied', async () => {
            jest.spyOn(SecureRecorder, 'hasPermission').mockResolvedValue(false);

            await voiceState.checkPermission();

            expect(SecureRecorder.hasPermission).toHaveBeenCalled();
            expect(voiceState.hasPermission$.get()).toBe(false);
        });

        it('checkPermission resolves and keeps hasPermission to false when the check throws', async () => {
            jest.spyOn(SecureRecorder, 'hasPermission').mockRejectedValue(new Error('microphone unavailable'));

            await expect(voiceState.checkPermission()).resolves.toBeUndefined();

            expect(voiceState.hasPermission$.get()).toBe(false);
            expect(mockLogger.error).toHaveBeenCalledWith('[VoiceCalibrationState] permission check failed', {
                error: 'microphone unavailable',
            });
        });

        it('requestPermission sets hasPermission to true when granted', async () => {
            jest.spyOn(SecureRecorder, 'requestPermission').mockResolvedValue(true);

            await voiceState.requestPermission();

            expect(SecureRecorder.requestPermission).toHaveBeenCalled();
            expect(voiceState.hasPermission$.get()).toBe(true);
        });

        it('requestPermission sets hasPermission to false when denied', async () => {
            jest.spyOn(SecureRecorder, 'requestPermission').mockResolvedValue(false);

            await voiceState.requestPermission();

            expect(SecureRecorder.requestPermission).toHaveBeenCalled();
            expect(voiceState.hasPermission$.get()).toBe(false);
        });

        it('calibrateVoice should return early if permission not granted', async () => {
            // Set permission to false
            if (typeof voiceState.hasPermission$?.set === 'function') {
                voiceState.hasPermission$.set(false);
            }

            mockCalibrator.captureVoiceSample = jest.fn();

            await voiceState.calibrateVoice(therapist);

            // Should not call captureVoiceSample since permission is denied
            expect(mockCalibrator.captureVoiceSample).not.toHaveBeenCalled();
            expect(mockLogger.error).toHaveBeenCalledWith(
                '[VoiceCalibrationState] calibrateVoice called without permission',
            );
        });

        it('calibrateVoice should proceed when permission is granted', async () => {
            // Set permission to true
            if (typeof voiceState.hasPermission$?.set === 'function') {
                voiceState.hasPermission$.set(true);
            }

            const fakeBiocode = new Biocode([1, 2, 3], 0.8);
            mockCalibrator.captureVoiceSample = jest.fn().mockResolvedValue(new Float32Array([0.1]));
            mockCalibrator.generateBiocode = jest.fn().mockResolvedValue(fakeBiocode);

            await voiceState.calibrateVoice(therapist);

            // the first tap takes only the close capture; the screen then invites the far one
            expect(mockCalibrator.captureVoiceSample).toHaveBeenCalledTimes(1);
            expect(mockCalibrator.captureVoiceSample).toHaveBeenCalledWith(mockAppConfig.voiceCalibrationDurationMs);
            expect(mockCalibrator.generateBiocode).toHaveBeenCalledWith(expect.any(Float32Array), ReferenceDistance.Close);
            expect(therapist.biocode).toEqual(fakeBiocode.getVector());
            expect(voiceState.isAwaitingFarCapture$.get()).toBe(true);
            expect(voiceState.isCalibrated$.get()).toBe(false);
        });

        it('calibrateVoice far capture completes the enrollment on the second tap', async () => {
            voiceState.hasPermission$.set(true);

            const fakeCloseBiocode = new Biocode([1, 2, 3], 0.8);
            const fakeFarBiocode = new Biocode([3, 2, 1], 0.8);
            mockCalibrator.captureVoiceSample = jest.fn().mockResolvedValue(new Float32Array([0.1]));
            mockCalibrator.generateBiocode = jest
                .fn()
                .mockResolvedValueOnce(fakeCloseBiocode)
                .mockResolvedValueOnce(fakeFarBiocode);

            await voiceState.calibrateVoice(therapist);
            await voiceState.captureFarVoice(therapist);

            expect(mockCalibrator.generateBiocode).toHaveBeenLastCalledWith(expect.any(Float32Array), ReferenceDistance.Far);
            expect(therapist.biocode).toEqual(fakeCloseBiocode.getVector());
            expect(therapist.farVector).toEqual(fakeFarBiocode.getVector());
            expect(voiceState.isAwaitingFarCapture$.get()).toBe(false);
            expect(voiceState.isCalibrated$.get()).toBe(true);
        });

        it('reset clears hasPermission', () => {
            voiceState.hasPermission$.set(true);

            voiceState.reset();

            expect(voiceState.hasPermission$.get()).toBe(false);
        });
    });

    describe('ensureSpeakerModel', () => {
        it('delegates to the preparer and flags the model ready', async () => {
            await voiceState.ensureSpeakerModel();

            expect(mockSpeakerModelPreparer.prepare).toHaveBeenCalled();
            expect(voiceState.isSpeakerModelReady$.get()).toBe(true);
            expect(voiceState.isSpeakerModelDownloading$.get()).toBe(false);
        });

        it('clears the downloading flag when the preparation fails', async () => {
            (mockSpeakerModelPreparer.prepare as jest.Mock).mockRejectedValueOnce(new Error('download failed'));

            await expect(voiceState.ensureSpeakerModel()).rejects.toThrow('download failed');

            expect(voiceState.isSpeakerModelReady$.get()).toBe(false);
            expect(voiceState.isSpeakerModelDownloading$.get()).toBe(false);
        });
    });
});
