import { RecordingTooShortException } from '@/Exception/RecordingTooShortException';
import { VoiceCalibrationException } from '@/Exception';
import { VoiceCalibrationIssue } from '@/Exception/VoiceCalibrationIssue';
import { VoiceCalibrator } from '@/InferenceModel/SpeakerRecognition/VoiceCalibrator';
import { SpeakerVector } from '@/InferenceModel/SpeakerRecognition/SpeakerVector';

const mockLoggerFns = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
};

const mockRecorderFns = {
    capture: jest.fn<Promise<string>, [durationMs: number]>(),
    getPcm: jest.fn<Promise<Float32Array>, []>(),
};

const mockRuntimeFns = {
    load: jest.fn<Promise<void>, [capability: string]>(),
    run: jest.fn(),
};

const defaultSpeakerVector = new SpeakerVector([0.1, 0.2, 0.3], 0.9);

const mockSpeakerVectorExtractor = {
    extract: jest.fn<Promise<SpeakerVector>, [pcm: Float32Array]>(),
};

const createCalibrator = (isRealDevice = false): VoiceCalibrator =>
    new VoiceCalibrator(
        mockRecorderFns as any,
        mockSpeakerVectorExtractor as any,
        mockRuntimeFns as any,
        mockLoggerFns as any,
        isRealDevice,
    );

const CALIBRATION_MS = 5000;
const SAMPLES_PER_MS = 16;
/** One second of speech-level audio (0.1 RMS) inside an otherwise silent sample. */
const voicedRangePcm = (durationMs: number, voicedFromMs: number, voicedToMs: number, amplitude = 0.1): Float32Array => {
    const pcm = new Float32Array(durationMs * SAMPLES_PER_MS).fill(0);
    pcm.fill(amplitude, voicedFromMs * SAMPLES_PER_MS, voicedToMs * SAMPLES_PER_MS);

    return pcm;
};

describe('VoiceCalibrator – ZOMBIE tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // ensure runtime.load resolves by default so later tests don't inherit a
        // rejection from the 'Zero' case.
        mockRuntimeFns.load.mockResolvedValue(undefined);

        // default capture should return a file path; the PCM is provided via getPcm.
        mockRecorderFns.capture.mockResolvedValue('/tmp/fake-recording.enc');
        mockRecorderFns.getPcm.mockResolvedValue(new Float32Array(80000));
        mockSpeakerVectorExtractor.extract.mockResolvedValue(defaultSpeakerVector);
    });

    it('Zero – propagates load failure', async () => {
        mockRuntimeFns.load.mockRejectedValue(new Error('Speaker ID artifact path unavailable'));

        const calibrator = createCalibrator();

        await expect(calibrator.generateBiocode(new Float32Array([0]))).rejects.toThrow(
            'Speaker ID artifact path unavailable',
        );
        expect(mockRuntimeFns.load).toHaveBeenCalledWith('speaker_id');
    });

    it('One – captures and generates a biocode', async () => {
        const calibrator = createCalibrator();
        const pcm = await calibrator.captureVoiceSample(5000);
        const result = await calibrator.generateBiocode(pcm);

        expect(result.getVector()).toEqual(defaultSpeakerVector.vector);
        expect(result.getConfidence()).toBe(defaultSpeakerVector.confidence);
        expect(mockRecorderFns.capture).toHaveBeenCalledTimes(1);
        expect(mockRecorderFns.getPcm).toHaveBeenCalledTimes(1);
        expect(mockRuntimeFns.load).toHaveBeenCalledWith('speaker_id');
    });

    it('Many – consecutive runs capture and extract each time', async () => {
        const calibrator = createCalibrator();

        await calibrator.captureVoiceSample(1000);
        await calibrator.generateBiocode(new Float32Array([0]));

        await calibrator.captureVoiceSample(1000);
        await calibrator.generateBiocode(new Float32Array([0]));

        expect(mockRecorderFns.capture).toHaveBeenCalledTimes(2);
        expect(mockRuntimeFns.load).toHaveBeenCalledTimes(1);
    });

    it('Boundary – respects configured calibration duration', async () => {
        const durationMs = 1234;
        const calibrator = createCalibrator();

        await calibrator.captureVoiceSample(durationMs);

        expect(mockRecorderFns.capture).toHaveBeenCalledWith(durationMs);
    });

    it('captureVoiceSample – records and returns PCM', async () => {
        const calibrator = createCalibrator();
        const pcm = await calibrator.captureVoiceSample(2500);

        expect(mockRecorderFns.capture).toHaveBeenCalledWith(2500);
        expect(mockRecorderFns.getPcm).toHaveBeenCalled();
        expect(pcm.length).toBe(80000);
    });

    it('generateBiocode – runs the model and wraps the raw embedding', async () => {
        const calibrator = createCalibrator();
        const pcm = new Float32Array([0.1, 0.2, 0.3]);

        const biocode = await calibrator.generateBiocode(pcm);

        expect(mockRuntimeFns.load).toHaveBeenCalledWith('speaker_id');
        expect(mockSpeakerVectorExtractor.extract).toHaveBeenCalledWith(pcm);
        expect(biocode.getVector()).toEqual(defaultSpeakerVector.vector);
        expect(biocode.getConfidence()).toBe(defaultSpeakerVector.confidence);
    });

    it('Short – propagates RecordingTooShortException from recorder', async () => {
        const err = new RecordingTooShortException(80000, 5000);
        mockRecorderFns.getPcm.mockRejectedValueOnce(err);

        const calibrator = createCalibrator();
        await expect(calibrator.captureVoiceSample(1000)).rejects.toBe(err);
        expect(mockRuntimeFns.load).not.toHaveBeenCalled();

        expect(mockLoggerFns.error).toHaveBeenCalledWith(
            '[VoiceCalibrator] captureVoiceSample failed',
            expect.objectContaining({ error: err }),
        );
    });

    it('Exception – propagates microphone capture failures', async () => {
        const error = new Error('microphone unavailable');
        mockRecorderFns.capture.mockRejectedValueOnce(error);

        const calibrator = createCalibrator();

        await expect(calibrator.captureVoiceSample(1000)).rejects.toThrow(error);
        expect(mockRuntimeFns.load).not.toHaveBeenCalled();
    });

    it('Quality – rejects a silent sample on a real device before loading the model', async () => {
        const calibrator = createCalibrator(true);

        await expect(calibrator.generateBiocode(new Float32Array(CALIBRATION_MS * SAMPLES_PER_MS))).rejects.toMatchObject(
            { issue: VoiceCalibrationIssue.SilentSample },
        );
        expect(mockRuntimeFns.load).not.toHaveBeenCalled();
        expect(mockSpeakerVectorExtractor.extract).not.toHaveBeenCalled();
    });

    it('Quality – rejects a sample carrying too little speech on a real device', async () => {
        const calibrator = createCalibrator(true);

        await expect(calibrator.generateBiocode(voicedRangePcm(CALIBRATION_MS, 0, 1000))).rejects.toMatchObject({
            issue: VoiceCalibrationIssue.SpeechTooShort,
        });
        expect(mockSpeakerVectorExtractor.extract).not.toHaveBeenCalled();
    });

    it('Quality – logs the measured metrics when it rejects a sample', async () => {
        const calibrator = createCalibrator(true);

        await expect(calibrator.generateBiocode(voicedRangePcm(CALIBRATION_MS, 0, 1000))).rejects.toMatchObject({
            issue: VoiceCalibrationIssue.SpeechTooShort,
        });

        expect(mockLoggerFns.warn).toHaveBeenCalledWith(
            '[VoiceCalibrator] calibration sample rejected',
            expect.objectContaining({
                issue: VoiceCalibrationIssue.SpeechTooShort,
                voicedMs: expect.any(Number),
                nbWindows: expect.any(Number),
                saturationRatio: expect.any(Number),
            }),
        );
    });

    it('Quality – rejects a clipping sample on a real device', async () => {
        const calibrator = createCalibrator(true);

        await expect(
            calibrator.generateBiocode(voicedRangePcm(CALIBRATION_MS, 0, CALIBRATION_MS, 1)),
        ).rejects.toMatchObject({ issue: VoiceCalibrationIssue.SaturatedSample });
    });

    it('Quality – rejects a degenerate zero embedding before storing it', async () => {
        mockSpeakerVectorExtractor.extract.mockResolvedValue(new SpeakerVector([0, 0, 0], 0));
        const calibrator = createCalibrator(true);

        await expect(calibrator.generateBiocode(voicedRangePcm(CALIBRATION_MS, 0, CALIBRATION_MS))).rejects.toMatchObject(
            { issue: VoiceCalibrationIssue.DegenerateVector },
        );
    });

    it('Quality – rejects a non-finite embedding before storing it', async () => {
        mockSpeakerVectorExtractor.extract.mockResolvedValue(new SpeakerVector([Number.NaN, 0.2, 0.3], 0.9));
        const calibrator = createCalibrator(false);

        await expect(calibrator.generateBiocode(new Float32Array([0.1, 0.2, 0.3]))).rejects.toMatchObject({
            issue: VoiceCalibrationIssue.DegenerateVector,
        });
    });

    it('Quality – keeps calibration usable in silence on the emulator', async () => {
        const calibrator = createCalibrator(false);

        const biocode = await calibrator.generateBiocode(new Float32Array(CALIBRATION_MS * SAMPLES_PER_MS));

        expect(biocode.getVector()).toEqual(defaultSpeakerVector.vector);
        expect(mockSpeakerVectorExtractor.extract).toHaveBeenCalled();
    });

    it('Quality – accepts a speech-level sample on a real device', async () => {
        const calibrator = createCalibrator(true);

        const biocode = await calibrator.generateBiocode(voicedRangePcm(CALIBRATION_MS, 0, 4000));

        expect(biocode.getVector()).toEqual(defaultSpeakerVector.vector);
    });
});
