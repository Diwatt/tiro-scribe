import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/AudioCutterPolicy';
import { PreRoll } from '../../../src/Pipeline/Cut/PreRoll';

const SAMPLE_RATE_HZ = 16000;
const WINDOW_SAMPLES = 512;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const CAPACITY = Math.floor(POLICY.paddingMs / ((WINDOW_SAMPLES / SAMPLE_RATE_HZ) * 1000));

const makeWindow = (fillValue: number): Float32Array => {
    const window = new Float32Array(WINDOW_SAMPLES);
    window.fill(fillValue);

    return window;
};

describe('PreRoll', () => {
    it('keeps only the most recent windows up to its capacity and empties itself on takeStoredWindows', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        for (let index = 0; index < CAPACITY + 2; index += 1) {
            preRoll.addWindow(makeWindow(index));
        }

        const windows = preRoll.takeStoredWindows();
        expect(windows).toHaveLength(CAPACITY);
        expect(windows[0]?.[0]).toBe(2);
        expect(preRoll.takeStoredWindows()).toEqual([]);
    });

    it('stores a defensive copy of each pushed window', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);
        const window = makeWindow(1);

        preRoll.addWindow(window);
        window.fill(99);

        expect(preRoll.takeStoredWindows()[0]?.[0]).toBe(1);
    });

    it('replaces its whole content on refill', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);
        preRoll.addWindow(makeWindow(1));

        preRoll.replaceWindows([makeWindow(2), makeWindow(3)]);

        const windows = preRoll.takeStoredWindows();
        expect(windows).toHaveLength(2);
        expect(windows[0]?.[0]).toBe(2);
        expect(windows[1]?.[0]).toBe(3);
    });

    it('empties itself on clear', () => {
        const preRoll = new PreRoll(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);
        preRoll.addWindow(makeWindow(1));

        preRoll.clear();

        expect(preRoll.takeStoredWindows()).toEqual([]);
    });
});
