import { PipelineException } from '@/Exception';
import { AsrRunInputBuilder } from '../../src/Pipeline/Cut/AsrRunInputBuilder';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const WINDOW_MS = 32;

const makeBuilder = (): AsrRunInputBuilder => new AsrRunInputBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ);

const windowAt = (streamStartSample: number): Float32Array => {
    const window = new Float32Array(WINDOW_SAMPLES);
    window.fill(streamStartSample);

    return window;
};

describe('AsrRunInputBuilder', () => {
    describe('store', () => {
        it('should anchor the input on the first stored window', () => {
            const builder = makeBuilder();

            builder.store(windowAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);
            builder.store(windowAt(3 * WINDOW_SAMPLES), 3 * WINDOW_SAMPLES);

            expect(builder.getFirstStoredStreamSample()).toBe(2 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(2 * WINDOW_SAMPLES);
        });

        it('should keep a defensive copy of the stored window', () => {
            const builder = makeBuilder();
            const window = windowAt(0);

            builder.store(window, 0);
            window.fill(987654);

            expect(builder.getStoredWindows()[0][0]).not.toBe(987654);
        });

        it('should re-anchor on the first store after a reset', () => {
            const builder = makeBuilder();

            builder.store(windowAt(0), 0);
            builder.reset();
            builder.store(windowAt(16 * WINDOW_SAMPLES), 16 * WINDOW_SAMPLES);

            expect(builder.getFirstStoredStreamSample()).toBe(16 * WINDOW_SAMPLES);
        });
    });

    describe('flushThrough', () => {
        it('should return null for a zero count and store nothing changes', () => {
            const builder = makeBuilder();
            builder.store(windowAt(0), 0);

            expect(builder.flushThrough(0)).toBeNull();
            expect(builder.getNbStoredSamples()).toBe(WINDOW_SAMPLES);
            expect(builder.getFirstStoredStreamSample()).toBe(0);
        });

        it('should return null on an empty builder', () => {
            expect(makeBuilder().flushThrough(1)).toBeNull();
        });

        it('should return exactly the first windows as one contiguous segment at input offset 0', () => {
            const builder = makeBuilder();
            builder.store(windowAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);
            builder.store(windowAt(3 * WINDOW_SAMPLES), 3 * WINDOW_SAMPLES);
            builder.store(windowAt(4 * WINDOW_SAMPLES), 4 * WINDOW_SAMPLES);

            const input = builder.flushThrough(2);
            const segment = input?.getSegments()[0];

            expect(input).not.toBeNull();
            expect(input?.getSegments()).toHaveLength(1);
            expect(segment?.offsetInInput).toBe(0);
            expect(segment?.nbSamples).toBe(2 * WINDOW_SAMPLES);
            expect(segment?.streamStartSample).toBe(2 * WINDOW_SAMPLES);
            expect(segment?.startMs).toBe(2 * WINDOW_MS);
            expect(segment?.endMs).toBe(4 * WINDOW_MS);
            expect(input?.getSamples().length).toBe(2 * WINDOW_SAMPLES);
            expect(input?.getSamples()[0]).toBe(2 * WINDOW_SAMPLES);
            expect(input?.getSamples()[WINDOW_SAMPLES]).toBe(3 * WINDOW_SAMPLES);
        });

        it('should keep the tail and advance the anchor to the next expected sample', () => {
            const builder = makeBuilder();
            builder.store(windowAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);
            builder.store(windowAt(3 * WINDOW_SAMPLES), 3 * WINDOW_SAMPLES);
            builder.store(windowAt(4 * WINDOW_SAMPLES), 4 * WINDOW_SAMPLES);

            builder.flushThrough(2);

            expect(builder.getFirstStoredStreamSample()).toBe(4 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(WINDOW_SAMPLES);

            const input = builder.flushThrough(1);

            expect(input?.getSegments()[0].streamStartSample).toBe(4 * WINDOW_SAMPLES);
            expect(input?.startMs).toBe(4 * WINDOW_MS);
        });

        it('should return everything when asked beyond the stored count', () => {
            const builder = makeBuilder();
            builder.store(windowAt(0), 0);
            builder.store(windowAt(WINDOW_SAMPLES), WINDOW_SAMPLES);

            const input = builder.flushThrough(10);

            expect(input?.getSamples().length).toBe(2 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(0);
        });
    });

    describe('copyTailWindows', () => {
        it('should return defensive copies of the last windows in stream order', () => {
            const builder = makeBuilder();
            builder.store(windowAt(0), 0);
            builder.store(windowAt(WINDOW_SAMPLES), WINDOW_SAMPLES);
            builder.store(windowAt(2 * WINDOW_SAMPLES), 2 * WINDOW_SAMPLES);

            const tail = builder.copyTailWindows(2);

            expect(tail).toHaveLength(2);
            expect(tail[0][0]).toBe(WINDOW_SAMPLES);
            expect(tail[1][0]).toBe(2 * WINDOW_SAMPLES);
            tail[0].fill(987654);
            expect(builder.getStoredWindows()[1][0]).toBe(WINDOW_SAMPLES);
        });

        it('should clamp the count to the stored windows', () => {
            const builder = makeBuilder();
            builder.store(windowAt(0), 0);

            expect(builder.copyTailWindows(10)).toHaveLength(1);
        });
    });

    describe('flushAll', () => {
        it('should return every stored window and empty the builder', () => {
            const builder = makeBuilder();
            builder.store(windowAt(0), 0);
            builder.store(windowAt(WINDOW_SAMPLES), WINDOW_SAMPLES);

            const input = builder.flushAll();

            expect(input?.getSamples().length).toBe(2 * WINDOW_SAMPLES);
            expect(builder.getNbStoredSamples()).toBe(0);
        });

        it('should return null when nothing is stored', () => {
            expect(makeBuilder().flushAll()).toBeNull();
        });
    });

    describe('reset', () => {
        it('should drop every stored window', () => {
            const builder = makeBuilder();
            builder.store(windowAt(0), 0);
            builder.store(windowAt(WINDOW_SAMPLES), WINDOW_SAMPLES);

            builder.reset();

            expect(builder.getNbStoredSamples()).toBe(0);
            expect(builder.getStoredWindows()).toHaveLength(0);
        });
    });

    describe('exceptions', () => {
        it('should reject a zero window size', () => {
            expect(() => new AsrRunInputBuilder(0, SAMPLE_RATE_HZ)).toThrow(PipelineException);
        });

        it('should reject a negative sample rate', () => {
            expect(() => new AsrRunInputBuilder(WINDOW_SAMPLES, -SAMPLE_RATE_HZ)).toThrow(PipelineException);
        });
    });
});
