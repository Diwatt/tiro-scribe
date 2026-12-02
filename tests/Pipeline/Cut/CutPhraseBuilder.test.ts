import { PipelineException } from '@/Exception';
import { CutPhraseBuilder } from '../../../src/Pipeline/Cut/CutPhraseBuilder';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SEGMENT_MS = 32;

const makeBuilder = (): CutPhraseBuilder => new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ);

const frameAt = (streamStartSample: number): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill(streamStartSample);

    return segment;
};

describe('CutPhraseBuilder', () => {
    describe('store', () => {
        it('should anchor the input on the first stored segment', () => {
            const builder = makeBuilder();

            builder.store(frameAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);
            builder.store(frameAt(3 * WINDOW_SAMPLES), 3 * WINDOW_SAMPLES);

            expect(builder.getFirstStoredStreamSample()).toBe(2 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(2 * WINDOW_SAMPLES);
        });

        it('should keep a defensive copy of the stored segment', () => {
            const builder = makeBuilder();
            const segment = frameAt(0);

            builder.store(segment, 0);
            segment.fill(987654);

            expect(builder.getStoredFrames()[0][0]).not.toBe(987654);
        });

        it('should re-anchor on the first store after a reset', () => {
            const builder = makeBuilder();

            builder.store(frameAt(0), 0);
            builder.reset();
            builder.store(frameAt(16 * WINDOW_SAMPLES), 16 * WINDOW_SAMPLES);

            expect(builder.getFirstStoredStreamSample()).toBe(16 * WINDOW_SAMPLES);
        });
    });

    describe('flushThrough', () => {
        it('should return null for a zero count and store nothing changes', () => {
            const builder = makeBuilder();
            builder.store(frameAt(0), 0);

            expect(builder.flushThrough(0, 0)).toBeNull();
            expect(builder.getNbStoredSamples()).toBe(WINDOW_SAMPLES);
            expect(builder.getFirstStoredStreamSample()).toBe(0);
        });

        it('should return null on an empty builder', () => {
            expect(makeBuilder().flushThrough(1, 0)).toBeNull();
        });

        it('should return exactly the first segments as one contiguous segment at input offset 0', () => {
            const builder = makeBuilder();
            builder.store(frameAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);
            builder.store(frameAt(3 * WINDOW_SAMPLES), 3 * WINDOW_SAMPLES);
            builder.store(frameAt(4 * WINDOW_SAMPLES), 4 * WINDOW_SAMPLES);

            const input = builder.flushThrough(2, 2);
            const segment = input?.getSegments()[0];

            expect(input).not.toBeNull();
            expect(input?.getSegments()).toHaveLength(1);
            expect(segment?.offsetInInput).toBe(0);
            expect(segment?.nbSamples).toBe(2 * WINDOW_SAMPLES);
            expect(segment?.streamStartSample).toBe(2 * WINDOW_SAMPLES);
            expect(segment?.startMs).toBe(2 * SEGMENT_MS);
            expect(segment?.endMs).toBe(4 * SEGMENT_MS);
            expect(input?.voicedMs).toBe(2 * SEGMENT_MS);
            expect(input?.getSamples().length).toBe(2 * WINDOW_SAMPLES);
            expect(input?.getSamples()[0]).toBe(2 * WINDOW_SAMPLES);
            expect(input?.getSamples()[WINDOW_SAMPLES]).toBe(3 * WINDOW_SAMPLES);
        });

        it('should keep the tail and advance the anchor to the next expected sample', () => {
            const builder = makeBuilder();
            builder.store(frameAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);
            builder.store(frameAt(3 * WINDOW_SAMPLES), 3 * WINDOW_SAMPLES);
            builder.store(frameAt(4 * WINDOW_SAMPLES), 4 * WINDOW_SAMPLES);

            builder.flushThrough(2, 1);

            expect(builder.getFirstStoredStreamSample()).toBe(4 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(WINDOW_SAMPLES);

            const input = builder.flushThrough(1, 1);

            expect(input?.getSegments()[0].streamStartSample).toBe(4 * WINDOW_SAMPLES);
            expect(input?.startMs).toBe(4 * SEGMENT_MS);
        });

        it('should return everything when asked beyond the stored count', () => {
            const builder = makeBuilder();
            builder.store(frameAt(0), 0);
            builder.store(frameAt(WINDOW_SAMPLES), WINDOW_SAMPLES);

            const input = builder.flushThrough(10, 2);

            expect(input?.getSamples().length).toBe(2 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(0);
        });
    });

    describe('copyTailFrames', () => {
        it('should return defensive copies of the last segments in stream order', () => {
            const builder = makeBuilder();
            builder.store(frameAt(0), 0);
            builder.store(frameAt(WINDOW_SAMPLES), WINDOW_SAMPLES);
            builder.store(frameAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);

            const tail = builder.copyTailFrames(2);

            expect(tail).toHaveLength(2);
            expect(tail[0][0]).toBe(WINDOW_SAMPLES);
            expect(tail[1][0]).toBe(2 * WINDOW_SAMPLES);
            tail[0].fill(987654);
            expect(builder.getStoredFrames()[1][0]).toBe(WINDOW_SAMPLES);
        });

        it('should clamp the count to the stored segments', () => {
            const builder = makeBuilder();
            builder.store(frameAt(0), 0);

            expect(builder.copyTailFrames(10)).toHaveLength(1);
        });
    });

    describe('flushAll', () => {
        it('should return every stored segment and empty the builder', () => {
            const builder = makeBuilder();
            builder.store(frameAt(0), 0);
            builder.store(frameAt(WINDOW_SAMPLES), WINDOW_SAMPLES);

            const input = builder.flushAll(1);

            expect(input?.voicedMs).toBe(SEGMENT_MS);
            expect(input?.getSamples().length).toBe(2 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(0);
        });

        it('should return null when nothing is stored', () => {
            expect(makeBuilder().flushAll(0)).toBeNull();
        });
    });

    describe('reset', () => {
        it('should drop every stored segment', () => {
            const builder = makeBuilder();
            builder.store(frameAt(0), 0);
            builder.store(frameAt(WINDOW_SAMPLES), WINDOW_SAMPLES);

            builder.reset();

            expect(builder.getNbStoredSamples()).toBe(0);
            expect(builder.getStoredFrames()).toHaveLength(0);
        });
    });

    describe('exceptions', () => {
        it('should reject a zero segment size', () => {
            expect(() => new CutPhraseBuilder(0, SAMPLE_RATE_HZ)).toThrow(PipelineException);
        });

        it('should reject a negative sample rate', () => {
            expect(() => new CutPhraseBuilder(WINDOW_SAMPLES, -SAMPLE_RATE_HZ)).toThrow(PipelineException);
        });
    });
});
