import {
    NextTokenScoreVector,
    TimestampGrammar,
    TimestampsMode,
    TokenRuleSetting,
    TypeScriptTokenPicker,
    WhisperModelSetting,
} from '@/InferenceModel/Asr';

const VOCAB = 50_500; // wide enough for TS_BEGIN + MAX_INITIAL_TIMESTAMP_INDEX + 1
const TS_BEGIN = 50365;
const NOTIMESTAMPS = 50364;
const EOS = 50257;
const MAX_INITIAL_TIMESTAMP_INDEX = 50;

const makePicker = (suppressTokens: readonly number[] = []): TypeScriptTokenPicker => {
    const settings = new WhisperModelSetting(
        new TokenRuleSetting(EOS, NOTIMESTAMPS, TS_BEGIN, MAX_INITIAL_TIMESTAMP_INDEX, suppressTokens, [220, EOS]),
        50258,
        { fr: 50265 },
        50360,
    );

    return new TypeScriptTokenPicker(settings, new TimestampGrammar(settings));
};

const makeScores = (values: Readonly<Record<number, number>>, fill = -10): NextTokenScoreVector => {
    const scores = new NextTokenScoreVector(new Float32Array(VOCAB).fill(fill));
    for (const [tokenId, value] of Object.entries(values)) {
        scores.values[Number(tokenId)] = value;
    }

    return scores;
};

describe(TypeScriptTokenPicker, () => {
    it('picks the best allowed text token and skips the suppressed ones', () => {
        const picker = makePicker([123]);
        const scores = makeScores({ 123: 9.0, 200: 8.0 });

        const pick = picker.pick(scores, [5], false, TimestampsMode.WithTimestamps);

        expect(pick.token).toBe(200);
        expect(pick.logProbability).toBeLessThan(0);
    });

    it('picks a timestamp when the timestamp mass dominates', () => {
        const picker = makePicker();
        const scores = makeScores({ 100: 1.0, [TS_BEGIN]: 5.0 });

        const pick = picker.pick(scores, [5], false, TimestampsMode.WithTimestamps);

        expect(pick.token).toBe(TS_BEGIN);
    });

    it('opens the whole vocabulary as text in notimestamps mode', () => {
        const picker = makePicker();
        const scores = makeScores({ 100: 4.0, 50400: 9.0 });

        const pick = picker.pick(scores, [5], false, TimestampsMode.WithoutTimestamps);

        expect(pick.token).toBe(50400);
    });

    it('rejects a step where the rules forbid the whole vocabulary', () => {
        const picker = makePicker(Array.from({ length: TS_BEGIN }, (_, tokenId) => tokenId));
        const scores = makeScores({}, -1);

        expect(() =>
            picker.pick(scores, [TS_BEGIN + 10, TS_BEGIN + 20], false, TimestampsMode.WithTimestamps),
        ).toThrow(/no allowed token/);
    });
});
