import { TimestampsMode, TokenRules, TokenScores, WhisperModelSettings } from '@/InferenceModel/Asr';

const VOCAB = 50_500; // wide enough for TS_BEGIN + MAX_INITIAL_TIMESTAMP_INDEX + 1
const TS_BEGIN = 50365;
const NOTIMESTAMPS = 50364;
const EOS = 50257;

type ScoreValues = Readonly<Record<number, number>>;

const makeScores = (values: ScoreValues): TokenScores => {
    const scores = new TokenScores(new Float32Array(VOCAB).fill(-1));
    for (const [tokenId, value] of Object.entries(values)) {
        scores.values[Number(tokenId)] = value;
    }

    return scores;
};

const makeApply = (suppressTokens: readonly number[] = []): ((scores: TokenScores, generated: readonly number[], isFirstGeneratedStep: boolean, mode: TimestampsMode) => number) => {
    const modelSettings = new WhisperModelSettings(EOS, 50258, NOTIMESTAMPS, TS_BEGIN, suppressTokens, [220, EOS], 50, { fr: 50265 }, 50360);
    const tokenRules = new TokenRules(modelSettings);

    return (scores, generated, isFirstGeneratedStep, mode) => {
        tokenRules.apply(scores, generated, isFirstGeneratedStep, mode);

        return scores.pickBest();
    };
};

describe(TokenRules, () => {
    it('masks suppress tokens in notimestamps mode and keeps the rest intact', () => {
        const apply = makeApply([123, 456]);
        const scores = makeScores({ 123: 5.0, 200: 4.0 });

        expect(apply(scores, [], false, TimestampsMode.WithoutTimestamps)).toBe(200);
        expect(scores.values[123]).toBe(-Infinity);
        expect(scores.values[200]).toBeCloseTo(4.0, 5);
        expect(scores.values[220]).toBeCloseTo(-1.0, 5);
    });

    it('masks the begin-suppress tokens on the first generated step only', () => {
        const apply = makeApply();
        const firstStep = makeScores({ 220: 6.0, [EOS]: 7.0, 100: 4.0 });

        expect(apply(firstStep, [], true, TimestampsMode.WithoutTimestamps)).toBe(100);
        expect(firstStep.values[220]).toBe(-Infinity);
        expect(firstStep.values[EOS]).toBe(-Infinity);

        const laterStep = makeScores({ 220: 6.0, [EOS]: 7.0, 100: 4.0 });

        expect(apply(laterStep, [5, 6], false, TimestampsMode.WithoutTimestamps)).toBe(EOS);
        expect(laterStep.values[220]).toBeCloseTo(6.0, 5);
    });

    it('masks the notimestamps token in timestamps mode', () => {
        const apply = makeApply();
        const scores = makeScores({ 100: 10.0, 200: 3.0, [NOTIMESTAMPS]: 3.5 });

        expect(apply(scores, [5], false, TimestampsMode.WithTimestamps)).toBe(100);
        expect(scores.values[NOTIMESTAMPS]).toBe(-Infinity);
    });

    it('restricts the first generated step to the first 50 timestamps', () => {
        const apply = makeApply();
        const scores = makeScores({ 300: 10.0, 50416: 9.0, 50390: 8.0, [NOTIMESTAMPS]: 12.0 });

        expect(apply(scores, [], true, TimestampsMode.WithTimestamps)).toBe(50390);
        expect(scores.values[300]).toBe(-Infinity);
        expect(scores.values[50364]).toBe(-Infinity);
        expect(scores.values[50416]).toBe(-Infinity);
        expect(scores.values[50390]).toBeCloseTo(8.0, 5);
        expect(scores.values[TS_BEGIN]).toBeCloseTo(-1.0, 5);
        expect(scores.values[TS_BEGIN + 50]).toBeCloseTo(-1.0, 5);
    });

    it('forces text after two timestamps in a row', () => {
        const apply = makeApply();
        const scores = makeScores({ 300: 10.0, 50405: 9.0 });

        expect(apply(scores, [50400, 50401], false, TimestampsMode.WithTimestamps)).toBe(300);
        expect(scores.values[300]).toBeCloseTo(10.0, 5);
        expect(scores.values[50405]).toBe(-Infinity);
    });

    it('allows only EOS or a later timestamp right after a closing timestamp', () => {
        const apply = makeApply();
        const scores = makeScores({ 100: 10.0, [EOS]: 6.0, 50401: 9.0, 50400: 12.0 });

        expect(apply(scores, [300, 50400], false, TimestampsMode.WithTimestamps)).toBe(50400);
        expect(scores.values[100]).toBe(-Infinity);
        expect(scores.values[EOS]).toBe(-Infinity);
        expect(scores.values[50400]).toBeCloseTo(12.0, 5);
        expect(scores.values[50401]).toBeCloseTo(9.0, 5);
    });

    it('excludes past timestamps from recurring (monotonicity)', () => {
        const apply = makeApply();
        const scores = makeScores({ 300: 10.0, 50400: 8.0, 50401: 9.0 });

        expect(apply(scores, [300, 50400, 5], false, TimestampsMode.WithTimestamps)).toBe(300);
        expect(scores.values[50400]).toBe(-Infinity);
        expect(scores.values[50401]).toBeCloseTo(9.0, 5);
    });

    it('masks text when the aggregate timestamp probability dominates', () => {
        const apply = makeApply();
        const values: Record<number, number> = { 100: 5.0 };
        for (let index = 0; index < 60; index++) {
            values[TS_BEGIN + index] = 4.9;
        }
        const scores = makeScores(values);

        expect(apply(scores, [5], false, TimestampsMode.WithTimestamps)).toBe(TS_BEGIN);
        expect(scores.values[100]).toBe(-Infinity);
    });

    it('keeps text when the best text token dominates the timestamp mass', () => {
        const apply = makeApply();
        const values: Record<number, number> = { 100: 5.0 };
        for (let index = 0; index < 3; index++) {
            values[TS_BEGIN + index] = 2.0;
        }
        const scores = makeScores(values);

        expect(apply(scores, [5], false, TimestampsMode.WithTimestamps)).toBe(100);
        expect(scores.values[100]).toBeCloseTo(5.0, 5);
        expect(scores.values[TS_BEGIN]).toBeCloseTo(2.0, 5);
    });

    it('never writes beyond the vocabulary size', () => {
        const apply = makeApply([2000]);
        const scores = new TokenScores(new Float32Array(10).fill(-1));
        scores.values[5] = 4.0;

        expect(() => apply(scores, [], false, TimestampsMode.WithoutTimestamps)).not.toThrow();
        expect(() => apply(scores, [], true, TimestampsMode.WithoutTimestamps)).not.toThrow();
        expect(scores.values[5]).toBeCloseTo(4.0, 5);

        // timestamp ranges clamp to the (tiny) vocabulary size instead of throwing
        expect(() => apply(scores, [], true, TimestampsMode.WithTimestamps)).not.toThrow();
    });
});
