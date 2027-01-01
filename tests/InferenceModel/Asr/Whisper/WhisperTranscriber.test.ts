import { TokenGenerationReport, TokenGenerationResult, TailLoopGuard,
    TokenRuleSetting, WhisperTranscriber, WhisperModelSetting, WhisperTokenDecoder } from '@/InferenceModel/Asr';

const EOS_TOKEN = 50257;

const VOCAB: Record<string, number> = {
    '<pad>': 0,
    // byte-level BPE: the GPT-2 byte alphabet encodes a leading space as 'Ġ'
    'Ġpremiere': 300,
    'Ġphrase': 301,
    'Ġfin': 400,
};
const ADDED_TOKENS: Record<string, number> = { '<|0.00|>': 50365 };

const makeModelSettings = (): WhisperModelSetting =>
    new WhisperModelSetting(
        new TokenRuleSetting(EOS_TOKEN, 50364, 50365, 50, [], [220, EOS_TOKEN]),
        50258,
        { fr: 50265 },
        50360,
    );

const makeTranscriber = (): WhisperTranscriber =>
    new WhisperTranscriber(WhisperTokenDecoder.fromAssets(VOCAB, ADDED_TOKENS), makeModelSettings());

const generatedOf = (
    tokenIds: readonly number[],
    overrides: Partial<TokenGenerationReport> = {},
    isLoopBroken = false,
): TokenGenerationResult =>
    new TokenGenerationResult(
        tokenIds,
        tokenIds.map(() => -0.1),
        new TokenGenerationReport(
            overrides.nbGeneratedTokens ?? tokenIds.length,
            overrides.nbSpecialTokens ?? 0,
            overrides.nbDecodeSteps ?? tokenIds.length + 2,
            overrides.isTruncated ?? false,
            overrides.nbLoopBreaks ?? 0,
            overrides.loopBreakMs ?? null,
        ),
        isLoopBroken,
        0,
        0,
    );

describe(WhisperTranscriber, () => {
    it('cuts the generated tokens into one segment per closed timestamp pair', () => {
        const run = makeTranscriber().buildTranscription(
            generatedOf([50365, 300, 301, 50415, 50417, 400, EOS_TOKEN], { nbGeneratedTokens: 7, nbDecodeSteps: 9 }),
        );

        expect(run.segments).toHaveLength(2);
        expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
        expect(run.segments[1]).toMatchObject({
            startMs: 1040,
            endMs: WhisperTranscriber.SEGMENT_MS,
            text: ' fin',
        });
        // the mean token log-probability maps to an honest confidence
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
        expect(run.segments[0].confidence).toBeLessThan(1);
        expect(run.generation.nbGeneratedTokens).toBe(7);
        expect(run.generation.nbDecodeSteps).toBe(9);
        expect(run.generation.isTruncated).toBe(false);
        expect(run.generation.nbLoopBreaks).toBe(0);
        expect(run.generation.loopBreakMs).toBeNull();
    });

    it('forces the low confidence on the tail segment of a broken loop', () => {
        const run = makeTranscriber().buildTranscription(
            generatedOf(
                [50365, 300, 301, 50415, 50415, 300],
                { isTruncated: true, nbLoopBreaks: 1, loopBreakMs: 1000 },
                true,
            ),
        );

        expect(run.segments).toHaveLength(2);
        expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
        expect(run.segments[1].confidence).toBe(TailLoopGuard.LOOP_BREAK_CONFIDENCE);
        expect(run.generation.loopBreakMs).toBe(1000);
    });

    it('flags the fast repeated tail of a piece the token ratio missed', () => {
        // one word repeated eight times inside a two-timestamp piece: the copies
        // sit inside a diverse tail, the compression ratio stays silent
        const run = makeTranscriber().buildTranscription(
            generatedOf([50365, 300, 50415, 50416, 301, 301, 301, 301, 301, 301, 301, 301, 50417, EOS_TOKEN]),
        );

        expect(run.generation.isTruncated).toBe(true);
        expect(run.generation.nbLoopBreaks).toBe(1);
        expect(run.generation.loopBreakMs).toBe(1_020);
        expect(run.segments).toHaveLength(2);
        expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1_000, text: ' premiere' });
        expect(run.segments[1].confidence).toBe(TailLoopGuard.LOOP_BREAK_CONFIDENCE);
    });

    it('never flags a repeated tail the piece reads at a natural pace', () => {
        // four repeats of one word spread over a whole second: real speech
        const run = makeTranscriber().buildTranscription(
            generatedOf([50365, 300, 301, 301, 301, 301, 400, EOS_TOKEN]),
        );

        expect(run.generation.nbLoopBreaks).toBe(0);
        expect(run.generation.isTruncated).toBe(false);
        expect(run.generation.loopBreakMs).toBeNull();
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
    });
});
