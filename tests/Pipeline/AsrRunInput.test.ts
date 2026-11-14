/**
 * AsrRunInput Tests - ZOMBIE Methodology
 *
 * Z - Zero: no samples, no segments rejected at creation
 * O - One: single segment mapping
 * M - Many: segments chained across trimmed gaps
 * B - Boundaries: offsets at segment edges, clamping outside stored audio
 * I - Interfaces: absoluteMsAt / segmentIndexAt contract, token bucketing per
 *     segment, SpeechTurn building
 * E - Exceptions: inconsistent segments, empty input, unaccounted samples
 */

import { PipelineException } from '@/Exception';
import { SpeechTurn } from '@/Entity';
import { AsrRunInput } from '../../src/Pipeline/Cut/AsrRunInput';
import { AudioSegment } from '../../src/Pipeline/Cut/AudioSegment';

const SAMPLE_RATE_HZ = 16000;
const SEGMENT_A_SAMPLES = 1600;
const SEGMENT_B_SAMPLES = 800;

const makeSegments = (): AudioSegment[] => [
    AudioSegment.create(1000, 1100, 0, SEGMENT_A_SAMPLES, 16000),
    AudioSegment.create(2000, 2050, SEGMENT_A_SAMPLES, SEGMENT_B_SAMPLES, 32000),
];

const makeSamples = (nbSamples: number): Float32Array => new Float32Array(nbSamples);

const makeRunInput = (): AsrRunInput =>
    AsrRunInput.create(
        SAMPLE_RATE_HZ,
        1000,
        2050,
        makeSegments(),
        makeSamples(SEGMENT_A_SAMPLES + SEGMENT_B_SAMPLES),
    );

describe('AsrRunInput - ZOMBIE Tests', () => {
    describe('Z - Zero Tests', () => {
        it('should expose stored samples and segments unchanged', () => {
            const input = makeRunInput();

            expect(input.getSamples().length).toBe(SEGMENT_A_SAMPLES + SEGMENT_B_SAMPLES);
            expect(input.getSegments()).toHaveLength(2);
            expect(input.startMs).toBe(1000);
            expect(input.endMs).toBe(2050);
        });
    });

    describe('O - One Tests', () => {
        it('should map an offset inside the first segment to its absolute time', () => {
            const input = makeRunInput();

            expect(input.absoluteMsAt(0)).toBe(1000);
            expect(input.absoluteMsAt(50)).toBe(1050);
        });
    });

    describe('M - Many Tests', () => {
        it('should map an offset inside the second segment across the trimmed gap', () => {
            const input = makeRunInput();

            expect(input.absoluteMsAt(120)).toBe(2020);
        });

        it('should route times to their holding segment in stream order', () => {
            const input = makeRunInput();

            expect(input.segmentIndexAt(1000)).toBe(0);
            expect(input.segmentIndexAt(1050)).toBe(0);
            expect(input.segmentIndexAt(1500)).toBe(1);
            expect(input.segmentIndexAt(2020)).toBe(1);
        });
    });

    describe('B - Boundary Tests', () => {
        it('should clamp offsets outside the stored audio to the segment bounds', () => {
            const input = makeRunInput();

            expect(input.absoluteMsAt(-1)).toBe(1000);
            expect(input.absoluteMsAt(100000)).toBe(2050);
        });

        it('should clamp unknown times to the outermost segments', () => {
            const input = makeRunInput();

            expect(input.segmentIndexAt(0)).toBe(0);
            expect(input.segmentIndexAt(100000)).toBe(1);
            expect(input.segmentIndexAt(2100)).toBe(1);
        });
    });

    describe('I - Interface Tests', () => {
        it('should bucket each token id into the segment holding its encoder frame', () => {
            const input = makeRunInput();

            const buckets = input.bucketTokenIdsPerSegment([10, 11, 12, 13], [0, 5, 12, 15], 10);

            expect(buckets).toEqual([[10, 11], [12, 13]]);
        });

        it('should build one SpeechTurn per segment, unattributed, with the decoded texts and metadata', () => {
            const input = makeRunInput();

            const speechTurns = input.toSpeechTurns(['alpha', 'beta'], 1, 'fr');

            expect(speechTurns).toHaveLength(2);
            expect(speechTurns[0]).toBeInstanceOf(SpeechTurn);
            expect(speechTurns[0].startTime).toBe(1000);
            expect(speechTurns[0].endTime).toBe(1100);
            expect(speechTurns[0].text).toBe('alpha');
            expect(speechTurns[0].speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
            expect(speechTurns[0].confidence).toBe(1);
            expect(speechTurns[0].languageTag).toBe('fr');
            expect(speechTurns[0].speakerConfidence).toBeNull();
            expect(speechTurns[1].startTime).toBe(2000);
            expect(speechTurns[1].endTime).toBe(2050);
            expect(speechTurns[1].text).toBe('beta');
            expect(speechTurns[0].id).not.toBe(speechTurns[1].id);
        });
    });

    describe('E - Exception Tests', () => {
        it('should reject segments that do not tile the stored samples contiguously', () => {
            const segments = [AudioSegment.create(1000, 1100, 1, SEGMENT_A_SAMPLES, 16000)];

            expect(() => AsrRunInput.create(SAMPLE_RATE_HZ, 0, 100, segments, makeSamples(SEGMENT_A_SAMPLES))).toThrow(
                PipelineException,
            );
        });

        it('should reject an input without segments', () => {
            expect(() => AsrRunInput.create(SAMPLE_RATE_HZ, 0, 100, [], makeSamples(2400))).toThrow(PipelineException);
        });

        it('should reject an input whose segments do not account for every sample', () => {
            expect(() =>
                AsrRunInput.create(
                    SAMPLE_RATE_HZ,
                    0,
                    100,
                    makeSegments(),
                    makeSamples(SEGMENT_A_SAMPLES + SEGMENT_B_SAMPLES + 1),
                ),
            ).toThrow(PipelineException);
        });
    });
});
