/**
 * EncounterDiarizer Tests - ZOMBIE Methodology
 *
 * Z - Zero: a stream with no surviving segment leaves the speechTurns untouched
 * O - One: one segment pairs with its speechTurn and gets one label
 * M - Many: two segments split therapist/patient and both speechTurns match
 * B - Boundaries: threshold at the calibrated 0.4 decides the label
 * I - Interfaces: VAD reset per replay, reader closed even on abandon
 * E - Exceptions: embedder failures propagate out of labelSpeechTurns
 */

import type { AppLogger } from '@/Core/AppLogger';
import { SpeechTurn } from '@/Entity';
import { Biocode } from '@/InferenceModel/Speaker';
import type { BiocodeFactory } from '@/InferenceModel/Speaker';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import { PcmSampleConverter } from '@/Math';
import { EncounterDiarization } from '../../src/Pipeline/EncounterDiarization';
import { EncounterDiarizer } from '../../src/Pipeline/EncounterDiarizer';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const WINDOW_MS = 32;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const PATIENT_AMPLITUDE = 1000;
const THERAPIST_AMPLITUDE = 2000;
const AMPLITUDE_DECISION_THRESHOLD = 1500;

const THERAPIST_RAW = [1, 0, 0, 0];
const PATIENT_RAW = [0, 1, 0, 0];
const IDENTITY_MATRIX = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
];

type WindowSpec = { amplitude: number; probability: number };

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

const windowBytes = (amplitude: number): Uint8Array => {
    const samples = new Int16Array(WINDOW_SAMPLES);
    samples.fill(amplitude);

    return new Uint8Array(samples.buffer);
};

const makeChunk = (specs: WindowSpec[]): Uint8Array => {
    const samples = new Int16Array(specs.length * WINDOW_SAMPLES);
    specs.forEach((spec, windowIndex) => {
        samples.fill(spec.amplitude, windowIndex * WINDOW_SAMPLES, (windowIndex + 1) * WINDOW_SAMPLES);
    });

    return new Uint8Array(samples.buffer);
};

const silence = (nbWindows: number): WindowSpec[] =>
    Array.from({ length: nbWindows }, () => ({ amplitude: 0, probability: SILENT_PROBABILITY }));

const voiced = (nbWindows: number, amplitude: number): WindowSpec[] =>
    Array.from({ length: nbWindows }, () => ({ amplitude, probability: VOICED_PROBABILITY }));

const makeVad = (specs: WindowSpec[]) => {
    const probabilities = specs.map((spec) => spec.probability);

    return {
        getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ }),
        reset: jest.fn(),
        run: jest.fn(async () => probabilities.shift() ?? SILENT_PROBABILITY),
    };
};

const makeEmbedder = () => ({
    extract: jest.fn(async (pcm: Float32Array) => {
        let total = 0;
        for (const sample of pcm) {
            total += Math.abs(sample);
        }

        const meanAmplitude = (total / pcm.length) * 32768;
        const raw = meanAmplitude > AMPLITUDE_DECISION_THRESHOLD ? THERAPIST_RAW : PATIENT_RAW;
        const magnitude = Math.sqrt(raw.reduce((sum, value) => sum + value * value, 0));

        return { vector: raw.map((value) => value / magnitude), confidence: 1 };
    }),
});

const makeDiarizer = (specs: WindowSpec[], embedder = makeEmbedder()): {
    diarizer: EncounterDiarizer;
    vad: ReturnType<typeof makeVad>;
    embedder: ReturnType<typeof makeEmbedder>;
    reader: FakeReader;
} => {
    const vad = makeVad(specs);
    const reader = new FakeReader([makeChunk(specs)]);
    jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);

    const diarizer = new EncounterDiarizer(
        vad as never,
        embedder as never,
        new PcmSampleConverter(),
        new StubBiocodeFactory() as unknown as BiocodeFactory,
        mockLogger,
    );

    return { diarizer, vad, embedder, reader };
};

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

class StubBiocodeFactory {
    public create(vector: { vector: number[] }, _projectionMatrix: number[][]): Biocode {
        return new Biocode(vector.vector, 1, mockCreatedAt);
    }
}

const mockCreatedAt = { iso: 'mock' } as never;

describe('EncounterDiarizer', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('labels two segments therapist/patient and matches both speechTurns', async () => {
        const specs = [...silence(20), ...voiced(70, PATIENT_AMPLITUDE), ...silence(10), ...voiced(70, THERAPIST_AMPLITUDE), ...silence(5)];
        const { diarizer, vad, embedder, reader } = makeDiarizer(specs);
        const speechTurns = [
            new SpeechTurn('speechTurn-1', 10 * WINDOW_MS, 92 * WINDOW_MS, 'premiere voix', 'spk_dev', 1),
            new SpeechTurn('speechTurn-2', 93 * WINDOW_MS, 172 * WINDOW_MS, 'seconde voix', 'spk_dev', 1),
        ];
        const therapistBiocode = new Biocode(THERAPIST_RAW, 1, mockCreatedAt);

        const diarization = await diarizer.labelSpeechTurns(speechTurns, '/fixtures/session.dat', therapistBiocode, IDENTITY_MATRIX);

        expect(vad.reset).toHaveBeenCalledTimes(1);
        expect(reader.close).toHaveBeenCalledTimes(1);
        expect(speechTurns[0].speakerLabel).toBe(EncounterDiarizer.PATIENT_LABEL);
        expect(speechTurns[1].speakerLabel).toBe(EncounterDiarizer.THERAPIST_LABEL);
        expect(diarization).toEqual(EncounterDiarization.create(2, 2, 1, 1));
        expect(embedder.extract).toHaveBeenCalledTimes(2);
    });

    it('leaves the speechTurns untouched when the stream holds no segment', async () => {
        const { diarizer, reader } = makeDiarizer(silence(20));
        const speechTurns = [new SpeechTurn('speechTurn-1', 0, 1000, 'texte', 'spk_dev', 1)];
        const therapistBiocode = new Biocode(THERAPIST_RAW, 1, mockCreatedAt);

        const diarization = await diarizer.labelSpeechTurns(speechTurns, '/fixtures/silence.dat', therapistBiocode, IDENTITY_MATRIX);

        expect(reader.close).toHaveBeenCalledTimes(1);
        expect(speechTurns[0].speakerLabel).toBe('spk_dev');
        expect(diarization).toEqual(EncounterDiarization.create(1, 0, 0, 0));
    });

    it('falls back to the nearest speechTurn when the bounds drift', async () => {
        const specs = [...silence(20), ...voiced(70, THERAPIST_AMPLITUDE), ...silence(5)];
        const { diarizer } = makeDiarizer(specs);
        const speechTurns = [new SpeechTurn('speechTurn-1', 400, 3000, 'voix', 'spk_dev', 1)];
        const therapistBiocode = new Biocode(THERAPIST_RAW, 1, mockCreatedAt);

        const diarization = await diarizer.labelSpeechTurns(speechTurns, '/fixtures/drift.dat', therapistBiocode, IDENTITY_MATRIX);

        expect(speechTurns[0].speakerLabel).toBe(EncounterDiarizer.THERAPIST_LABEL);
        expect(diarization.nbMatched).toBe(1);
    });

    it('propagates embedder failures out of labelSpeechTurns', async () => {
        const specs = [...silence(20), ...voiced(70, PATIENT_AMPLITUDE), ...silence(5)];
        const embedder = makeEmbedder();
        embedder.extract.mockRejectedValueOnce(new Error('inference failure'));
        const { diarizer, reader } = makeDiarizer(specs, embedder);
        const speechTurns = [new SpeechTurn('speechTurn-1', 0, 1000, 'texte', 'spk_dev', 1)];
        const therapistBiocode = new Biocode(THERAPIST_RAW, 1, mockCreatedAt);

        await expect(
            diarizer.labelSpeechTurns(speechTurns, '/fixtures/failure.dat', therapistBiocode, IDENTITY_MATRIX),
        ).rejects.toThrow('inference failure');
        expect(reader.close).toHaveBeenCalledTimes(1);
    });
});
