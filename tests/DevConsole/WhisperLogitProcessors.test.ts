import { WhisperDecodeMode, WhisperLogitProcessors, WhisperSpecialTokens } from '@/InferenceModel/Asr';

const VOCAB = 50_500; // wide enough for TS_BEGIN + MAX_INITIAL_TIMESTAMP_INDEX + 1
const TS_BEGIN = 50365;
const NOTIMESTAMPS = 50364;
const EOS = 50257;

type LogitValues = Readonly<Record<number, number>>;

const makeLogits = (values: LogitValues): Float32Array => {
    const logits = new Float32Array(VOCAB).fill(-1);
    for (const [index, value] of Object.entries(values)) {
        logits[Number(index)] = value;
    }

    return logits;
};

const makeApply = (suppressTokens: readonly number[] = []): ((logits: Float32Array, generated: readonly number[], isFirstGeneratedStep: boolean, mode: WhisperDecodeMode) => number) => {
    const specialTokens = new WhisperSpecialTokens(EOS, 50258, NOTIMESTAMPS, TS_BEGIN, suppressTokens, [220, EOS], 50, { fr: 50265 }, 50360);
    const processors = new WhisperLogitProcessors(specialTokens);

    return (logits, generated, isFirstGeneratedStep, mode) => {
        processors.apply(logits, generated, isFirstGeneratedStep, mode);

        let best = 0;
        for (let index = 1; index < logits.length; index++) {
            if (logits[index] > logits[best]) {
                best = index;
            }
        }

        return best;
    };
};

describe(WhisperLogitProcessors, () => {
    it('masks suppress tokens in notimestamps mode and keeps the rest intact', () => {
        const apply = makeApply([123, 456]);
        const logits = makeLogits({ 123: 5.0, 200: 4.0 });

        expect(apply(logits, [], false, WhisperDecodeMode.NoTimestamps)).toBe(200);
        expect(logits[123]).toBe(-Infinity);
        expect(logits[200]).toBeCloseTo(4.0, 5);
        expect(logits[220]).toBeCloseTo(-1.0, 5);
    });

    it('masks the begin-suppress tokens on the first generated step only', () => {
        const apply = makeApply();
        const firstStep = makeLogits({ 220: 6.0, [EOS]: 7.0, 100: 4.0 });

        expect(apply(firstStep, [], true, WhisperDecodeMode.NoTimestamps)).toBe(100);
        expect(firstStep[220]).toBe(-Infinity);
        expect(firstStep[EOS]).toBe(-Infinity);

        const laterStep = makeLogits({ 220: 6.0, [EOS]: 7.0, 100: 4.0 });

        expect(apply(laterStep, [5, 6], false, WhisperDecodeMode.NoTimestamps)).toBe(EOS);
        expect(laterStep[220]).toBeCloseTo(6.0, 5);
    });

    it('masks the notimestamps token in timestamps mode', () => {
        const apply = makeApply();
        const logits = makeLogits({ 100: 10.0, 200: 3.0, [NOTIMESTAMPS]: 3.5 });

        expect(apply(logits, [5], false, WhisperDecodeMode.Timestamps)).toBe(100);
        expect(logits[NOTIMESTAMPS]).toBe(-Infinity);
    });

    it('restricts the first generated step to the first 50 timestamps', () => {
        const apply = makeApply();
        const logits = makeLogits({ 300: 10.0, 50416: 9.0, 50390: 8.0, [NOTIMESTAMPS]: 12.0 });

        expect(apply(logits, [], true, WhisperDecodeMode.Timestamps)).toBe(50390);
        expect(logits[300]).toBe(-Infinity);
        expect(logits[50364]).toBe(-Infinity);
        expect(logits[50416]).toBe(-Infinity);
        expect(logits[50390]).toBeCloseTo(8.0, 5);
        expect(logits[TS_BEGIN]).toBeCloseTo(-1.0, 5);
        expect(logits[TS_BEGIN + 50]).toBeCloseTo(-1.0, 5);
    });

    it('forces text after two timestamps in a row', () => {
        const apply = makeApply();
        const logits = makeLogits({ 300: 10.0, 50405: 9.0 });

        expect(apply(logits, [50400, 50401], false, WhisperDecodeMode.Timestamps)).toBe(300);
        expect(logits[300]).toBeCloseTo(10.0, 5);
        expect(logits[50405]).toBe(-Infinity);
    });

    it('allows only EOS or a later timestamp right after a closing timestamp', () => {
        const apply = makeApply();
        const logits = makeLogits({ 100: 10.0, [EOS]: 6.0, 50401: 9.0, 50400: 12.0 });

        expect(apply(logits, [300, 50400], false, WhisperDecodeMode.Timestamps)).toBe(50400);
        expect(logits[100]).toBe(-Infinity);
        expect(logits[EOS]).toBe(-Infinity);
        expect(logits[50400]).toBeCloseTo(12.0, 5);
        expect(logits[50401]).toBeCloseTo(9.0, 5);
    });

    it('excludes past timestamps from recurring (monotonicity)', () => {
        const apply = makeApply();
        const logits = makeLogits({ 300: 10.0, 50400: 8.0, 50401: 9.0 });

        expect(apply(logits, [300, 50400, 5], false, WhisperDecodeMode.Timestamps)).toBe(300);
        expect(logits[50400]).toBe(-Infinity);
        expect(logits[50401]).toBeCloseTo(9.0, 5);
    });

    it('masks text when the aggregate timestamp probability dominates', () => {
        const apply = makeApply();
        const values: Record<number, number> = { 100: 5.0 };
        for (let index = 0; index < 60; index++) {
            values[TS_BEGIN + index] = 4.9;
        }
        const logits = makeLogits(values);

        expect(apply(logits, [5], false, WhisperDecodeMode.Timestamps)).toBe(TS_BEGIN);
        expect(logits[100]).toBe(-Infinity);
    });

    it('keeps text when the best text token dominates the timestamp mass', () => {
        const apply = makeApply();
        const values: Record<number, number> = { 100: 5.0 };
        for (let index = 0; index < 3; index++) {
            values[TS_BEGIN + index] = 2.0;
        }
        const logits = makeLogits(values);

        expect(apply(logits, [5], false, WhisperDecodeMode.Timestamps)).toBe(100);
        expect(logits[100]).toBeCloseTo(5.0, 5);
        expect(logits[TS_BEGIN]).toBeCloseTo(2.0, 5);
    });

    it('never writes beyond the logits length', () => {
        const apply = makeApply([2000]);
        const logits = new Float32Array(10).fill(-1);
        logits[5] = 4.0;

        expect(() => apply(logits, [], false, WhisperDecodeMode.NoTimestamps)).not.toThrow();
        expect(() => apply(logits, [], true, WhisperDecodeMode.NoTimestamps)).not.toThrow();
        expect(logits[5]).toBeCloseTo(4.0, 5);

        // timestamp ranges clamp to the (tiny) logits length instead of throwing
        expect(() => apply(logits, [], true, WhisperDecodeMode.Timestamps)).not.toThrow();
    });
});
