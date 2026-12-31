jest.mock('@legendapp/state', () => jest.requireActual('../../stubs/LegendAppStateStub'));

jest.mock('@/Core/Container', () => ({
    Container: { get: jest.fn(), register: jest.fn() },
}));
jest.mock('react-native-device-info', () => ({
    isBluetoothHeadphonesConnectedSync: jest.fn(),
    isWiredHeadphonesConnectedSync: jest.fn(),
}));

import { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';
import { VoiceCalibrationState } from '@/ViewModel/Onboarding/VoiceCalibrationState';
import { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import type { SpeakerModelPreparer } from '@/ViewModel/Onboarding/SpeakerModelPreparer';
import { AppConfig } from '@/Core/AppConfig';
import { VoiceCalibrator } from '@/Service/VoiceCalibrator';
import { MicrophoneRouteKind } from '@/Service/MicrophoneRouteReader';
import type { MicrophoneRouteReader } from '@/Service/MicrophoneRouteReader';
import { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import { ReferenceDistance } from '@/InferenceModel/SpeakerRecognition/ReferenceDistance';
import { SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition/SpeakerModelContract';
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
const mockSpeakerModelPreparer = {
    prepare: jest.fn().mockResolvedValue(undefined),
    cancel: jest.fn(),
} as unknown as SpeakerModelPreparer;
const mockAppConfig = { voiceCalibrationDurationMs: 5000 } as unknown as AppConfig;
const mockCalibrator = {
    captureVoiceSample: jest.fn().mockResolvedValue(new Float32Array(16)),
    generateBiocode: jest.fn(async (_pcm: Float32Array, distance: ReferenceDistance) =>
        distance === ReferenceDistance.Close
            ? ({ getVector: () => [0.9, 0.1] } as unknown as Biocode)
            : ({ getVector: () => [0.2, 0.8] } as unknown as Biocode),
    ),
} as unknown as VoiceCalibrator;
const mockMicrophoneRouteReader = {
    read: jest.fn(() => MicrophoneRouteKind.BuiltIn),
} as unknown as MicrophoneRouteReader;

const makeTherapist = (): Therapist => new Therapist({ uuid: 'thera-1' });

describe('VoiceCalibrationState recalibration', () => {
    let voiceState: VoiceCalibrationState;
    let therapist: Therapist;

    beforeEach(() => {
        jest.clearAllMocks();
        therapist = makeTherapist();
        voiceState = new VoiceCalibrationState(
            mockLogger,
            mockLocalization,
            mockSpeakerModelPreparer,
            mockAppConfig,
            mockCalibrator,
            mockMicrophoneRouteReader,
        );
        voiceState.hasPermission$.set(true);
    });

    it('calibration lands the close reference on the first tap and flags the far step', async () => {
        await voiceState.calibrateVoice(therapist);

        expect(mockCalibrator.captureVoiceSample).toHaveBeenCalledTimes(1);
        expect(mockCalibrator.generateBiocode).toHaveBeenCalledWith(expect.any(Float32Array), ReferenceDistance.Close);
        expect(therapist.getBiocode()).toEqual([0.9, 0.1]);
        expect(therapist.getBiocodeModelVersion()).toBe(SpeakerModelContract.MODEL_VERSION);
        expect(therapist.getFarVector()).toEqual([]);
        expect(voiceState.isAwaitingFarCapture$.get()).toBe(true);
        expect(voiceState.isCalibrated$.get()).toBe(false);
        expect(voiceState.error$.get()).toBeUndefined();
    });

    it('the far tap lands the far reference, clears the flag and completes the calibration', async () => {
        await voiceState.calibrateVoice(therapist);
        await voiceState.captureFarVoice(therapist);

        expect(mockCalibrator.captureVoiceSample).toHaveBeenCalledTimes(2);
        expect(mockCalibrator.generateBiocode).toHaveBeenLastCalledWith(expect.any(Float32Array), ReferenceDistance.Far);
        expect(therapist.getBiocode()).toEqual([0.9, 0.1]);
        expect(therapist.getFarVector()).toEqual([0.2, 0.8]);
        expect(voiceState.isAwaitingFarCapture$.get()).toBe(false);
        expect(voiceState.isCalibrated$.get()).toBe(true);
        expect(voiceState.error$.get()).toBeUndefined();
    });

    it('the far tap is a no-op before the close capture', async () => {
        await voiceState.captureFarVoice(therapist);

        expect(mockCalibrator.captureVoiceSample).not.toHaveBeenCalled();
        expect(voiceState.isCalibrated$.get()).toBe(false);
    });

    it('calibration ends with the capture distance cleared', async () => {
        await voiceState.calibrateVoice(therapist);

        expect(voiceState.calibrationDistance$.get()).toBeNull();
    });

    it('isCalibrated clears while a second calibration is in flight', async () => {
        const captureGate: { release: (() => void) | null } = { release: null };
        mockCalibrator.captureVoiceSample = jest.fn(
            () =>
                new Promise<Float32Array>((resolve) => {
                    captureGate.release = () => resolve(new Float32Array(16));
                }),
        ) as unknown as typeof mockCalibrator.captureVoiceSample;

        const first = voiceState.calibrateVoice(therapist);
        await tick();
        captureGate.release?.();
        await flushCalibration();
        expect(voiceState.isCalibrated$.get()).toBe(false);
        expect(voiceState.isAwaitingFarCapture$.get()).toBe(true);

        const second = voiceState.captureFarVoice(therapist);
        await tick();
        expect(voiceState.isCalibrated$.get()).toBe(false);

        captureGate.release?.();
        await flushCalibration();
        await second;
        expect(voiceState.isCalibrated$.get()).toBe(true);
        expect(voiceState.isAwaitingFarCapture$.get()).toBe(false);
    });

    it('a missing calibration target reports the fallback wording', async () => {
        await voiceState.calibrateVoice(null);

        expect(voiceState.error$.get()).toBe('fallback calibration failure');
        expect(voiceState.isCalibrated$.get()).toBe(false);
    });

    describe('getCalibrationStatus', () => {
        it('a running speaker model download wins over the other inputs', () => {
            voiceState.hasPermission$.set(false);
            voiceState.isSpeakerModelDownloading$.set(true);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Downloading);
        });

        it('a missing microphone permission asks for it', () => {
            voiceState.hasPermission$.set(false);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.NeedsPermission);
        });

        it('an idle permitted state is ready to start', () => {
            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Ready);
        });

        it('a busy recording phase shows the close recording status', () => {
            voiceState.isBusy$.set(true);
            voiceState.calibrationPhase$.set('recording');
            voiceState.calibrationDistance$.set(ReferenceDistance.Close);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.RecordingClose);
        });

        it('a busy far recording phase shows the far recording status', () => {
            voiceState.isBusy$.set(true);
            voiceState.calibrationPhase$.set('recording');
            voiceState.calibrationDistance$.set(ReferenceDistance.Far);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.RecordingFar);
        });

        it('the wait between the two captures is its own status', () => {
            voiceState.isAwaitingFarCapture$.set(true);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.AwaitingFarCapture);
        });

        it('any other busy phase shows the processing status', () => {
            voiceState.isBusy$.set(true);

            expect(voiceState.getCalibrationStatus()).toBe(CalibrationStatus.Processing);
        });
    });

    describe('isMicrophoneFlowActive', () => {
        it('the permission ask, a capture and its compute engage the microphone flow', () => {
            voiceState.hasPermission$.set(false);
            expect(voiceState.isMicrophoneFlowActive()).toBe(true);

            voiceState.hasPermission$.set(true);
            voiceState.isBusy$.set(true);
            voiceState.calibrationPhase$.set('recording');
            voiceState.calibrationDistance$.set(ReferenceDistance.Close);
            expect(voiceState.isMicrophoneFlowActive()).toBe(true);

            voiceState.calibrationDistance$.set(ReferenceDistance.Far);
            expect(voiceState.isMicrophoneFlowActive()).toBe(true);

            voiceState.calibrationPhase$.set('processing');
            expect(voiceState.isMicrophoneFlowActive()).toBe(true);
        });

        it('idle, downloading and the far wait leave the microphone flow free', () => {
            voiceState.hasPermission$.set(true);
            expect(voiceState.isMicrophoneFlowActive()).toBe(false);

            voiceState.isSpeakerModelDownloading$.set(true);
            expect(voiceState.isMicrophoneFlowActive()).toBe(false);

            voiceState.isSpeakerModelDownloading$.set(false);
            voiceState.isAwaitingFarCapture$.set(true);
            expect(voiceState.isMicrophoneFlowActive()).toBe(false);
        });
    });

    describe('microphone route hint', () => {
        it('a Bluetooth route turns the hint on', () => {
            (mockMicrophoneRouteReader.read as jest.Mock).mockReturnValue(MicrophoneRouteKind.Bluetooth);

            voiceState.refreshMicrophoneRoute();

            expect(voiceState.microphoneRoute$.get()).toBe(MicrophoneRouteKind.Bluetooth);
            expect(voiceState.isMicrophoneOnBluetooth()).toBe(true);
        });

        it('a built-in route keeps the hint off', () => {
            (mockMicrophoneRouteReader.read as jest.Mock).mockReturnValue(MicrophoneRouteKind.BuiltIn);

            voiceState.refreshMicrophoneRoute();

            expect(voiceState.isMicrophoneOnBluetooth()).toBe(false);
        });

        it('reset clears the route hint', () => {
            voiceState.microphoneRoute$.set(MicrophoneRouteKind.Bluetooth);

            voiceState.reset();

            expect(voiceState.microphoneRoute$.get()).toBe(MicrophoneRouteKind.Unknown);
        });
    });

    describe('microphone route watch', () => {
        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            voiceState.stopMicrophoneRouteWatch();
            jest.useRealTimers();
        });

        it('start reads the route immediately then once per interval', () => {
            (mockMicrophoneRouteReader.read as jest.Mock).mockReturnValue(MicrophoneRouteKind.Bluetooth);

            voiceState.startMicrophoneRouteWatch();

            expect(voiceState.isMicrophoneOnBluetooth()).toBe(true);
            expect(mockMicrophoneRouteReader.read).toHaveBeenCalledTimes(1);

            jest.advanceTimersByTime(VoiceCalibrationState.ROUTE_WATCH_INTERVAL_MS);

            expect(mockMicrophoneRouteReader.read).toHaveBeenCalledTimes(2);
        });

        it('stop ends the polling', () => {
            voiceState.startMicrophoneRouteWatch();

            voiceState.stopMicrophoneRouteWatch();
            jest.advanceTimersByTime(3 * VoiceCalibrationState.ROUTE_WATCH_INTERVAL_MS);

            expect(mockMicrophoneRouteReader.read).toHaveBeenCalledTimes(1);
        });

        it('a read that flips to built-in clears the hint on the next tick', () => {
            (mockMicrophoneRouteReader.read as jest.Mock).mockReturnValue(MicrophoneRouteKind.Bluetooth);
            voiceState.startMicrophoneRouteWatch();

            (mockMicrophoneRouteReader.read as jest.Mock).mockReturnValue(MicrophoneRouteKind.BuiltIn);
            jest.advanceTimersByTime(VoiceCalibrationState.ROUTE_WATCH_INTERVAL_MS);

            expect(voiceState.isMicrophoneOnBluetooth()).toBe(false);
        });

        it('reset stops the polling', () => {
            voiceState.startMicrophoneRouteWatch();

            voiceState.reset();
            jest.advanceTimersByTime(3 * VoiceCalibrationState.ROUTE_WATCH_INTERVAL_MS);

            expect(mockMicrophoneRouteReader.read).toHaveBeenCalledTimes(1);
        });
    });
});

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

/** The two-capture sequence crosses a UI yield between the close and far phases. */
const flushCalibration = async (): Promise<void> => {
    await tick();
    await tick();
    await tick();
};
