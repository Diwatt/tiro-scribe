/**
 * EncounterDiarizer Tests - ZOMBIE Methodology
 *
 * Z - Zero: a stream with no voice phrase still attributes every job (patient, confidence 0)
 * O - One: one phrase pairs with one job and carries one speaker at full confidence
 * M - Many: two phrases attribute their jobs; a job straddling both speakers stays whole
 *     and diluted; a too-short trailing phrase is deduced from its neighbor (never dropped)
 * B - Boundaries: an equidistant phrase lands in the gray band (confidence 0.5);
 *     a session whose voice never reaches the therapist naming floor stays patient;
 *     two voices inside the naming margin stay patient (doubt never names a therapist);
 *     a single voice above the floor is the therapist's
 * I - Interfaces: VAD reset per replay, reader closed even on abandon, one CAM++ call per phrase;
 *     the result carries the aggregated patient biocode (null without a measured patient phrase)
 * E - Exceptions: embedder failures propagate out of attributeSpeakers
 */

import type { AppLogger } from '@/Core/AppLogger';
import { TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import { PcmSampleConverter, ProjectionMatrixFactory } from '@/Math';
import { Cryptography } from '@/Security';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { TimedText } from '@/InferenceModel/Asr';
import { DiarizationCalibration } from '../../../src/Pipeline/Diarize/Value/DiarizationCalibration';
import { EncounterDiarizer } from '../../../src/Pipeline/Diarize/EncounterDiarizer';
import { VoiceRecognizer } from '../../../src/Pipeline/Diarize/VoiceRecognizer';
import { RecordingCutter } from '../../../src/Pipeline/Cut/RecordingCutter';
import { VoiceLabel } from '../../../src/Pipeline/Diarize/Value/VoiceLabel';
import { VadProbabilityTrack } from '../../../src/Entity/Value/VadProbabilityTrack';

const POLICY = DiarizationCalibration.calibrated();

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SEGMENT_MS = 32;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const PATIENT_AMPLITUDE = 1000;
const THERAPIST_AMPLITUDE = 2000;
const AMPLITUDE_SPLIT_THRESHOLD = 1500;
const COS_20_DEGREES = 0.9396926;
const SIN_20_DEGREES = 0.3420201;

const THERAPIST_RAW = [1, 0, 0, 0];
const PATIENT_RAW = [0, 1, 0, 0];
const PATIENT_CENTROID = [0, 1, 0, 0];

type FrameSpec = { amplitude: number; probability: number };

class FakeReader {
    public readonly close = jest.fn().mockResolvedValue(undefined);

    public constructor(private readonly chunks: Uint8Array[]) {}

    public async *[Symbol.asyncIterator](): AsyncGenerator<DecryptedChunk> {
        let data = this.chunks.shift();
        while (data !== undefined) {
            yield { data, isLast: this.chunks.length === 0 };

            data = this.chunks.shift();
        }
    }
}

const makeReader = (chunks: Uint8Array[]): DecryptedStreamReader => new FakeReader(chunks) as unknown as DecryptedStreamReader;

const makeChunk = (specs: FrameSpec[]): Uint8Array => {
    const samples = new Int16Array(specs.length * WINDOW_SAMPLES);
    specs.forEach((spec, segmentIndex) => {
        samples.fill(spec.amplitude, segmentIndex * WINDOW_SAMPLES, (segmentIndex + 1) * WINDOW_SAMPLES);
    });

    return new Uint8Array(samples.buffer);
};

const silence = (nbFrames: number): FrameSpec[] =>
    Array.from({ length: nbFrames }, () => ({ amplitude: 0, probability: SILENT_PROBABILITY }));

const voiced = (nbFrames: number, amplitude: number): FrameSpec[] =>
    Array.from({ length: nbFrames }, () => ({ amplitude, probability: VOICED_PROBABILITY }));

const makeVad = (specs: FrameSpec[]) => {
    const probabilities = specs.map((spec) => spec.probability);

    return {
        getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ }),
        reset: jest.fn(),
        run: jest.fn(async () => probabilities.shift() ?? SILENT_PROBABILITY),
    };
};

const makeEmbedder = (therapistRaw = THERAPIST_RAW, patientRaw = PATIENT_RAW) => ({
    extract: jest.fn(async (pcm: Float32Array) => {
        let total = 0;
        for (const sample of pcm) {
            total += Math.abs(sample);
        }

        const meanAmplitude = (total / pcm.length) * 32768;
        const raw = meanAmplitude > AMPLITUDE_SPLIT_THRESHOLD ? therapistRaw : patientRaw;
        const magnitude = Math.sqrt(raw.reduce((sum, value) => sum + value * value, 0));

        return { vector: raw.map((value) => value / magnitude), confidence: 1 };
    }),
});

const makeDiarizer = (specs: FrameSpec[], embedder = makeEmbedder()): {
    diarizer: EncounterDiarizer;
    vad: ReturnType<typeof makeVad>;
    embedder: ReturnType<typeof makeEmbedder>;
    reader: FakeReader;
} => {
    const vad = makeVad(specs);
    const reader = new FakeReader([makeChunk(specs)]);
    jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);

    const inputSource = new RecordingCutter(vad as never, new PcmSampleConverter(), AudioCutterPolicy.createForDiarization());
    const diarizer = new EncounterDiarizer(new VoiceRecognizer(inputSource, embedder as never, mockLogger), mockLogger);

    return { diarizer, vad, embedder, reader };
};

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const makeVoiceReference = (farVector: number[] = []): TherapistVoiceReference => {
    const rotation = new ProjectionMatrixFactory(new Cryptography(), 'diarization-test').create('test-master-key', 4);

    return new TherapistVoiceReference('therapist-uuid-1', THERAPIST_RAW, farVector, rotation);
};

describe('EncounterDiarizer', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('attributes two phrases to their jobs at full confidence', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer, vad, embedder, reader } = makeDiarizer(specs);
        const jobs = [new TimedText(1000, 2000, 'premiere voix'), new TimedText(3500, 4800, 'seconde voix')];
        const reference = makeVoiceReference();

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/session.dat', reference);

        expect(vad.reset).toHaveBeenCalledTimes(1);
        expect(reader.close).toHaveBeenCalledTimes(1);
        expect(embedder.extract).toHaveBeenCalledTimes(2);
        expect(diarization.attributedTurns).toHaveLength(2);
        expect(diarization.attributedTurns[0].timedText.text).toBe('premiere voix');
        expect(diarization.attributedTurns[0].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(diarization.attributedTurns[0].speakerConfidence).toBe(1);
        expect(diarization.attributedTurns[1].speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(diarization.attributedTurns[1].speakerConfidence).toBe(1);
        expect(diarization.patientBiocode?.getVector()).toEqual(reference.patientRotation.rotate(PATIENT_CENTROID));
    });

    it('keeps a job straddling two speakers whole and dilutes its confidence', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs);
        const straddling = new TimedText(1000, 5000, 'dialogue');

        const diarization = await diarizer.attributeSpeakers([straddling], '/fixtures/mix.dat', makeVoiceReference());
        const attribution = diarization.attributedTurns[0];

        expect(attribution.timedText.startMs).toBe(1000);
        expect(attribution.timedText.endMs).toBe(5000);
        expect(attribution.speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(attribution.speakerConfidence).toBeLessThan(1);
    });

    it('deduces the speaker of a too-short trailing phrase instead of dropping it', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(40),
            ...voiced(15, PATIENT_AMPLITUDE),
        ];
        const { diarizer, embedder } = makeDiarizer(specs);
        const jobs = [new TimedText(1000, 2000, 'voix psy'), new TimedText(3500, 3900, 'fragment court')];

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/short.dat', makeVoiceReference());

        expect(embedder.extract).toHaveBeenCalledTimes(2);
        expect(diarization.attributedTurns[0].speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(diarization.attributedTurns[1].speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(diarization.attributedTurns[1].speakerConfidence).toBe(POLICY.deducedConfidence);
    });

    it('still attributes every job when the stream holds no voice', async () => {
        const { diarizer, reader } = makeDiarizer(silence(20));
        const jobs = [new TimedText(0, 1000, 'texte')];

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/silence.dat', makeVoiceReference());

        expect(reader.close).toHaveBeenCalledTimes(1);
        expect(diarization.attributedTurns[0].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(diarization.attributedTurns[0].speakerConfidence).toBe(0);
        expect(diarization.patientBiocode).toBeNull();
    });

    it('names a single-voice session below the naming floor patient and still fingerprints it', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs);
        const jobs = [new TimedText(1000, 2500, 'voix une'), new TimedText(6000, 8000, 'voix deux')];
        const reference = makeVoiceReference();

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/mono-patient.dat', reference);

        expect(diarization.attributedTurns[0].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(diarization.attributedTurns[1].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(diarization.attributedTurns[0].speakerConfidence).toBe(1);
        // the voice is a measured patient voiceprint: the fingerprint carries it
        expect(diarization.patientBiocode?.getVector()).toEqual(reference.patientRotation.rotate(PATIENT_CENTROID));
        expect(diarization.patientBiocode?.getConfidence()).toBe(1);
    });

    it('names the single voice therapist when it clears the naming floor', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs);
        const jobs = [new TimedText(1000, 2500, 'voix psy'), new TimedText(6000, 8000, 'suite psy')];

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/mono-therapist.dat', makeVoiceReference());

        expect(diarization.attributedTurns[0].speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(diarization.attributedTurns[1].speakerLabel).toBe(VoiceLabel.THERAPIST);
        expect(diarization.attributedTurns[0].speakerConfidence).toBe(1);
        expect(diarization.patientBiocode).toBeNull();
    });

    it('names nothing when the two voices sit inside the naming margin (doubt stays patient)', async () => {
        const nearTherapistRaw = [COS_20_DEGREES, SIN_20_DEGREES, 0, 0];
        const embedder = makeEmbedder(THERAPIST_RAW, nearTherapistRaw);
        const specs = [
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs, embedder);
        const jobs = [new TimedText(1000, 2000, 'premiere voix'), new TimedText(3500, 4800, 'seconde voix')];

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/close-voices.dat', makeVoiceReference());

        expect(diarization.attributedTurns[0].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(diarization.attributedTurns[1].speakerLabel).toBe(VoiceLabel.PATIENT);
        expect(diarization.patientBiocode).toBeNull();
    });

    it('propagates embedder failures out of attributeSpeakers', async () => {
        const specs = [...silence(20), ...voiced(55, PATIENT_AMPLITUDE), ...silence(5)];
        const embedder = makeEmbedder();
        embedder.extract.mockRejectedValueOnce(new Error('inference failure'));
        const { diarizer, reader } = makeDiarizer(specs, embedder);

        await expect(
            diarizer.attributeSpeakers(
                [new TimedText(0, 1000, 'texte')],
                '/fixtures/failure.dat',
                makeVoiceReference(),
            ),
        ).rejects.toThrow('inference failure');
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('logs the naming decision with the measured similarities when a voice is named', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs);

        await diarizer.attributeSpeakers(
            [new TimedText(1000, 2000, 'premiere voix'), new TimedText(3500, 4800, 'seconde voix')],
            '/fixtures/named.dat',
            makeVoiceReference(),
        );

        const namingCalls = (mockLogger.debug as jest.Mock).mock.calls.filter(
            (call) => call[0] === '[VoiceRecognizer] centroid naming',
        );
        const payload = namingCalls[namingCalls.length - 1]?.[1] as {
            bestSim: number;
            secondSim: number;
            margin: number;
            floor: number;
            minMargin: number;
            decision: string;
        };
        expect(payload.decision).toBe('named');
        expect(payload.floor).toBe(0.55);
        expect(payload.minMargin).toBe(0.1);
        expect(payload.bestSim).toBeGreaterThan(payload.floor);
        expect(payload.margin).toBeGreaterThan(payload.minMargin);
    });

    it('logs a rejected-floor decision when no voice reaches the naming floor', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs);

        await diarizer.attributeSpeakers(
            [new TimedText(1000, 2500, 'voix une'), new TimedText(6000, 8000, 'voix deux')],
            '/fixtures/rejected-floor.dat',
            makeVoiceReference(),
        );

        const namingCalls = (mockLogger.debug as jest.Mock).mock.calls.filter(
            (call) => call[0] === '[VoiceRecognizer] centroid naming',
        );
        const payload = namingCalls[namingCalls.length - 1]?.[1] as {
            bestSim: number;
            floor: number;
            decision: string;
        };
        expect(payload.decision).toBe('rejected-floor');
        expect(payload.bestSim).toBeLessThanOrEqual(payload.floor);
    });

    it('replays the same diarization from a persisted probability track without running the VAD', async () => {
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(5),
        ];
        const jobs = [new TimedText(1000, 2000, 'premiere voix'), new TimedText(3500, 4800, 'seconde voix')];
        const reference = makeDiarizer(specs);
        const referenceDiarization = await reference.diarizer.attributeSpeakers(
            jobs,
            '/fixtures/session.dat',
            makeVoiceReference(),
        );
        const track = new VadProbabilityTrack(Float32Array.from(specs.map((spec) => spec.probability)));
        const vad = makeVad(specs);
        const reader = new FakeReader([makeChunk(specs)]);
        jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);
        const inputSource = new RecordingCutter(
            vad as never,
            new PcmSampleConverter(),
            AudioCutterPolicy.createForDiarization(),
            track,
        );
        const embedder = makeEmbedder();
        const diarizer = new EncounterDiarizer(new VoiceRecognizer(inputSource, embedder as never, mockLogger), mockLogger);

        const diarization = await diarizer.attributeSpeakers(jobs, '/fixtures/session.dat', makeVoiceReference());

        expect(vad.run).not.toHaveBeenCalled();
        expect(vad.reset).not.toHaveBeenCalled();
        expect(embedder.extract).toHaveBeenCalledTimes(reference.embedder.extract.mock.calls.length);
        expect(
            diarization.attributedTurns.map((turn) => [
                turn.timedText.text,
                turn.speakerLabel,
                turn.speakerConfidence,
            ]),
        ).toEqual(
            referenceDiarization.attributedTurns.map((turn) => [
                turn.timedText.text,
                turn.speakerLabel,
                turn.speakerConfidence,
            ]),
        );
        expect(diarization.voiceprints).toEqual(referenceDiarization.voiceprints);
    });

    it('logs the winning reference per centroid on a bimodal reference (the mixed case never names)', async () => {
        // far capture along the patient direction: each voice matches its own
        // reference at ~1.0, the margin collapses and doubt stays patient
        const specs = [
            ...silence(20),
            ...voiced(55, PATIENT_AMPLITUDE),
            ...silence(20),
            ...voiced(55, THERAPIST_AMPLITUDE),
            ...silence(5),
        ];
        const { diarizer } = makeDiarizer(specs);

        const diarization = await diarizer.attributeSpeakers(
            [new TimedText(1000, 2000, 'premiere voix'), new TimedText(3500, 4800, 'seconde voix')],
            '/fixtures/bimodal.dat',
            makeVoiceReference(PATIENT_RAW),
        );

        const namingCalls = (mockLogger.debug as jest.Mock).mock.calls.filter(
            (call) => call[0] === '[VoiceRecognizer] centroid naming',
        );
        const payload = namingCalls[namingCalls.length - 1]?.[1] as {
            bestSim: number;
            margin: number;
            references: string[];
            decision: string;
        };
        expect(payload.bestSim).toBeGreaterThan(0.99);
        expect(payload.references).toHaveLength(2);
        expect(new Set(payload.references)).toEqual(new Set(['close', 'far']));
        expect(payload.margin).toBeLessThan(POLICY.therapistNaming.minMargin);
        expect(payload.decision).toBe('rejected-margin');
        expect(diarization.patientBiocode).toBeNull();
    });
});
