import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { PreRoll } from '../../../src/Pipeline/Cut/PreRoll';

const SAMPLE_RATE_HZ = 16000;
const WINDOW_SAMPLES = 512;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const CAPACITY = Math.floor(POLICY.paddingMs / ((WINDOW_SAMPLES / SAMPLE_RATE_HZ) * 1000));

const makeFrame = (fillValue: number): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill(fillValue);

    return segment;
};

describe('PreRoll', () => {
    it('keeps only the most recent segments up to its capacity and empties itself on takeStoredFrames', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        for (let index = 0; index < CAPACITY + 2; index += 1) {
            preRoll.addFrame(makeFrame(index));
        }

        const segments = preRoll.takeStoredFrames();
        expect(segments).toHaveLength(CAPACITY);
        expect(segments[0]?.[0]).toBe(2);
        expect(preRoll.takeStoredFrames()).toEqual([]);
    });

    it('stores a defensive copy of each pushed segment', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);
        const segment = makeFrame(1);

        preRoll.addFrame(segment);
        segment.fill(99);

        expect(preRoll.takeStoredFrames()[0]?.[0]).toBe(1);
    });

    it('replaces its whole content on refill', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);
        preRoll.addFrame(makeFrame(1));

        preRoll.replaceFrames([makeFrame(2), makeFrame(3)]);

        const segments = preRoll.takeStoredFrames();
        expect(segments).toHaveLength(2);
        expect(segments[0]?.[0]).toBe(2);
        expect(segments[1]?.[0]).toBe(3);
    });

    it('empties itself on clear', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);
        preRoll.addFrame(makeFrame(1));

        preRoll.clear();

        expect(preRoll.takeStoredFrames()).toEqual([]);
    });
});
