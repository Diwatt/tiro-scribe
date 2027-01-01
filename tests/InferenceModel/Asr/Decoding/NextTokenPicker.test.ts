import { ChosenToken, TiroDsp, TiroDspUnavailableException, GrammarState, TokenRule } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException } from '@/Exception';
import { NextTokenRange, TimestampsMode, NextTokenPicker, NextTokenScoreVector, TokenRuleSetting, WhisperModelSetting } from '@/InferenceModel/Asr';

const VOCAB = 50_500; // wide enough for TS_BEGIN + MAX_INITIAL_TIMESTAMP_INDEX + 1
const TS_BEGIN = 50365;
const NOTIMESTAMPS = 50364;
const EOS = 50257;
const MAX_INITIAL_TIMESTAMP_INDEX = 50;

type ScoreValues = Readonly<Record<number, number>>;

const makeScores = (values: ScoreValues): NextTokenScoreVector => {
    const scores = new NextTokenScoreVector(new Float32Array(VOCAB).fill(-1));
    for (const [tokenId, value] of Object.entries(values)) {
        scores.values[Number(tokenId)] = value;
    }

    return scores;
};

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeRules = (
    suppressTokens: readonly number[] = [],
    dsp: TiroDsp = new TiroDsp(),
    logger: AppLogger = makeLogger(),
): NextTokenPicker =>
    new NextTokenPicker(
        new WhisperModelSetting(
            new TokenRuleSetting(EOS, NOTIMESTAMPS, TS_BEGIN, MAX_INITIAL_TIMESTAMP_INDEX, suppressTokens, [220, EOS]),
            50258,
            { fr: 50265 },
            50360,
        ),
        dsp,
        logger,
    );

describe(NextTokenPicker, () => {
    it('masks suppress tokens in notimestamps mode and keeps the rest intact', () => {
        const rules = makeRules([123, 456]);
        const scores = makeScores({ 123: 5.0, 200: 4.0 });

        const decision = rules.decideNextToken(scores, [], false, TimestampsMode.WithoutTimestamps);

        expect(decision.token).toBe(200);
        expect(scores.values[200]).toBeCloseTo(4.0, 5);
    });

    it('masks the begin-suppress tokens on the first generated step only', () => {
        const rules = makeRules();
        const firstStep = makeScores({ 220: 6.0, [EOS]: 7.0, 100: 4.0 });

        expect(rules.decideNextToken(firstStep, [], true, TimestampsMode.WithoutTimestamps).token).toBe(100);

        const laterStep = makeScores({ 220: 6.0, [EOS]: 7.0, 100: 4.0 });

        expect(rules.decideNextToken(laterStep, [5, 6], false, TimestampsMode.WithoutTimestamps).token).toBe(EOS);
    });

    it('masks the notimestamps token in timestamps mode', () => {
        const rules = makeRules();
        const scores = makeScores({ 100: 10.0, 200: 3.0, [NOTIMESTAMPS]: 3.5 });

        expect(rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps).token).toBe(100);
    });

    it('keeps the notimestamps token as a normal token in notimestamps mode', () => {
        const rules = makeRules();
        const scores = makeScores({ 100: 4.0, [NOTIMESTAMPS]: 10.0 });

        expect(rules.decideNextToken(scores, [5], false, TimestampsMode.WithoutTimestamps).token).toBe(NOTIMESTAMPS);
    });

    it('restricts the first generated step to the first 50 timestamps', () => {
        const rules = makeRules();
        const scores = makeScores({ 300: 10.0, 50416: 9.0, 50390: 8.0, [NOTIMESTAMPS]: 12.0 });

        const decision = rules.decideNextToken(scores, [], true, TimestampsMode.WithTimestamps);

        expect(decision.token).toBe(50390);
    });

    it('forces text after two timestamps in a row', () => {
        const rules = makeRules();
        const scores = makeScores({ 300: 10.0, 50405: 9.0 });

        expect(rules.decideNextToken(scores, [50400, 50401], false, TimestampsMode.WithTimestamps).token).toBe(300);
    });

    it('allows only EOS or a later timestamp right after a closing timestamp', () => {
        const rules = makeRules();
        const scores = makeScores({ 100: 10.0, [EOS]: 6.0, 50401: 9.0, 50400: 12.0 });

        expect(rules.decideNextToken(scores, [300, 50400], false, TimestampsMode.WithTimestamps).token).toBe(50400);
    });

    it('excludes past timestamps from recurring (monotonicity)', () => {
        const rules = makeRules();
        const scores = makeScores({ 300: 10.0, 50400: 8.0, 50401: 9.0 });

        expect(rules.decideNextToken(scores, [300, 50400, 5], false, TimestampsMode.WithTimestamps).token).toBe(300);
    });

    it('lets the just-emitted timestamp recur while a segment is open', () => {
        const rules = makeRules();
        const scores = makeScores({ [EOS]: 6.0, 50400: 9.0, 50401: 8.0 });

        expect(rules.decideNextToken(scores, [7, 50400], false, TimestampsMode.WithTimestamps).token).toBe(50400);
    });

    it('masks text when the aggregate timestamp probability dominates', () => {
        const rules = makeRules();
        const values: Record<number, number> = { 100: 5.0 };
        for (let index = 0; index < 60; index++) {
            values[TS_BEGIN + index] = 4.9;
        }
        const scores = makeScores(values);

        expect(rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps).token).toBe(TS_BEGIN);
    });

    it('keeps text when the best text token dominates the timestamp mass', () => {
        const rules = makeRules();
        const values: Record<number, number> = { 100: 5.0 };
        for (let index = 0; index < 3; index++) {
            values[TS_BEGIN + index] = 2.0;
        }
        const scores = makeScores(values);

        const decision = rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps);

        expect(decision.token).toBe(100);
    });

    it('gives the gate winner the pick even when a text token outranks the best timestamp', () => {
        // a suppressed token holds the best text score the gate weighs, while
        // the timestamp region wins on mass: the pick must be the timestamp
        const rules = makeRules([100]);
        const values: Record<number, number> = { 100: 12.0, 200: 1.0 };
        for (let index = 0; index < 60; index++) {
            values[TS_BEGIN + index] = 5.0;
        }
        const scores = makeScores(values);

        const decision = rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps);

        expect(decision.token).toBe(TS_BEGIN);
    });

    it('carries the exact softmax as the confidence of a dominant token', () => {
        const rules = makeRules();
        const scores = makeScores({ 100: 10.0 });
        const expected = Math.log(1 / (1 + (VOCAB - 2) * Math.exp(-11)));

        const decision = rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps);

        expect(decision.token).toBe(100);
        expect(Math.abs(decision.logProbability - expected)).toBeLessThan(1e-9);
    });

    it('leaves the score array untouched', () => {
        const rules = makeRules([2000]);
        const scores = new NextTokenScoreVector(new Float32Array(10).fill(-1));
        scores.values[5] = 4.0;

        expect(rules.decideNextToken(scores, [], false, TimestampsMode.WithoutTimestamps).token).toBe(5);
        expect(rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps).token).toBe(5);
        expect(Array.from(scores.values)).toEqual(Array.from({ length: 10 }, (_, index) => (index === 5 ? 4 : -1)));
    });

    it('rejects a model whose suppression list reaches the timestamp region', () => {
        expect(() => makeRules([TS_BEGIN + 3])).toThrow();
    });

    it('throws when the rules forbid the whole vocabulary', () => {
        const rules = makeRules(Array.from({ length: TS_BEGIN }, (_, tokenId) => tokenId));
        const scores = new NextTokenScoreVector(new Float32Array(VOCAB).fill(-1));

        expect(() => rules.decideNextToken(scores, [TS_BEGIN + 10, TS_BEGIN + 20], false, TimestampsMode.WithTimestamps)).toThrow(
            /no allowed token/,
        );
    });

    it('opens the whole vocabulary as text in notimestamps mode', () => {
        const rules = makeRules();
        const scores = makeScores({ 100: 4.0, 50400: 9.0 });

        expect(rules.decideNextToken(scores, [5], false, TimestampsMode.WithoutTimestamps).token).toBe(50400);
    });

    it('closes the timestamp side for a whole-vocabulary zone', () => {
        const zones = NextTokenRange.allowAll(10);

        expect(zones.textEndId).toBe(10);
        expect(zones.timestampsFirstId).toBe(0);
        expect(zones.timestampsEndId).toBe(0);
    });
});

describe('NextTokenPicker equivalence with the retired chain', () => {
    /** Exact copy of the retired chain, straight from the reference semantics
     * of fixtures-local/whisper_decode.py apply_logit_processors: grammar
     * regions masked to -Infinity, mass gate read on log_softmax, suppression
     * applied after the gate, greedy pick keeping the lowest id on a tie, and
     * the exact softmax as the confidence. */
    const oracleDecide = (
        values: Float32Array,
        generated: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
        suppressTokens: readonly number[],
    ): { token: number; logProbability: number } => {
        const logits = Float64Array.from(values);
        if (mode === TimestampsMode.WithTimestamps) {
            logits[NOTIMESTAMPS] = -Infinity;
            const lastWasTs = generated.length >= 1 && generated[generated.length - 1] >= TS_BEGIN;
            const penultimateWasTs = generated.length < 2 || generated[generated.length - 2] >= TS_BEGIN;
            if (lastWasTs) {
                if (penultimateWasTs) {
                    for (let id = TS_BEGIN; id < logits.length; id++) {
                        logits[id] = -Infinity;
                    }
                } else {
                    for (let id = 0; id < EOS; id++) {
                        logits[id] = -Infinity;
                    }
                }
            }
            const timestamps = generated.filter((token) => token >= TS_BEGIN);
            let tsLast = TS_BEGIN;
            if (timestamps.length > 0) {
                tsLast =
                    lastWasTs && !penultimateWasTs ? timestamps[timestamps.length - 1] : timestamps[timestamps.length - 1] + 1;
            }
            for (let id = TS_BEGIN; id < tsLast; id++) {
                logits[id] = -Infinity;
            }
            if (isFirstGeneratedStep) {
                for (let id = 0; id < TS_BEGIN; id++) {
                    logits[id] = -Infinity;
                }
                for (let id = TS_BEGIN + MAX_INITIAL_TIMESTAMP_INDEX + 1; id < logits.length; id++) {
                    logits[id] = -Infinity;
                }
            }
            let bestScore = -Infinity;
            for (const score of logits) {
                if (score > bestScore) {
                    bestScore = score;
                }
            }
            let totalWeight = 0;
            let timestampWeight = 0;
            for (let id = 0; id < logits.length; id++) {
                const weight = Math.exp(logits[id] - bestScore);
                totalWeight += weight;
                if (id >= TS_BEGIN) {
                    timestampWeight += weight;
                }
            }
            const logDenominator = Math.log(totalWeight);
            const timestampLogprob = Math.log(timestampWeight) - logDenominator;
            let bestTextLogprob = -Infinity;
            for (let id = 0; id < Math.min(TS_BEGIN, logits.length); id++) {
                const logprob = logits[id] - bestScore - logDenominator;
                if (logprob > bestTextLogprob) {
                    bestTextLogprob = logprob;
                }
            }
            if (timestampLogprob > bestTextLogprob) {
                for (let id = 0; id < TS_BEGIN; id++) {
                    logits[id] = -Infinity;
                }
            }
        }
        for (const id of suppressTokens) {
            if (id >= 0 && id < logits.length) {
                logits[id] = -Infinity;
            }
        }
        if (isFirstGeneratedStep) {
            logits[220] = -Infinity;
            logits[EOS] = -Infinity;
        }
        let picked = 0;
        for (let id = 1; id < logits.length; id++) {
            if (logits[id] > logits[picked]) {
                picked = id;
            }
        }
        let best = -Infinity;
        for (const score of logits) {
            if (score > best) {
                best = score;
            }
        }
        let totalWeight = 0;
        for (const score of logits) {
            totalWeight += Math.exp(score - best);
        }

        return { token: picked, logProbability: logits[picked] - best - Math.log(totalWeight) };
    };

    const mulberry32 = (seed: number): (() => number) => {
        let state = seed;

        return () => {
            state |= 0;
            state = (state + 0x6d2b79f5) | 0;
            let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
            mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

            return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
        };
    };

    const randomScores = (regime: 'flat' | 'peaked' | 'ramp' | 'spiky', draw: () => number): NextTokenScoreVector => {
        const values = new Float32Array(VOCAB);
        if (regime === 'ramp') {
            for (let id = 0; id < VOCAB; id++) {
                values[id] = -5 + (10 * id) / VOCAB + draw() * 0.01;
            }

            return new NextTokenScoreVector(values);
        }
        for (let id = 0; id < VOCAB; id++) {
            values[id] = regime === 'flat' ? draw() * 0.5 - 4 : draw() * 2 - 9;
        }
        if (regime === 'peaked') {
            values[Math.floor(draw() * TS_BEGIN)] = 12;
            values[TS_BEGIN + Math.floor(draw() * (VOCAB - TS_BEGIN))] = 9;
        }
        if (regime === 'spiky') {
            for (let spike = 0; spike < 40; spike++) {
                values[Math.floor(draw() * VOCAB)] = draw() * 9 - 1;
            }
        }

        return new NextTokenScoreVector(values);
    };

    const states = [
        { isFirst: true, generated: [] as number[] },
        { isFirst: false, generated: [] },
        { isFirst: false, generated: [5] },
        { isFirst: false, generated: [TS_BEGIN + 10] },
        { isFirst: false, generated: [TS_BEGIN + 10, 7] },
        { isFirst: false, generated: [TS_BEGIN + 10, TS_BEGIN + 20] },
    ];
    const regimes = ['flat', 'peaked', 'ramp', 'spiky'] as const;

    it.each(regimes)('agrees token for token and within 1e-4 on the confidence (%s scores)', (regime) => {
        const draw = mulberry32(42 + regime.length);
        const scores = randomScores(regime, draw);
        const rules = makeRules();

        for (const state of states) {
            const decision = rules.decideNextToken(scores, state.generated, state.isFirst, TimestampsMode.WithTimestamps);
            const oracle = oracleDecide(scores.values, state.generated, state.isFirst, TimestampsMode.WithTimestamps, []);

            expect(decision.token).toBe(oracle.token);
            expect(Math.abs(decision.logProbability - oracle.logProbability)).toBeLessThan(1e-4);
        }
    });

    it('agrees with suppressed tokens on the score array (gate weighs them, the pick does not)', () => {
        const draw = mulberry32(7);
        for (const regime of ['flat', 'peaked'] as const) {
            const scores = randomScores(regime, draw);
            const rules = makeRules([123, 456]);

            for (const state of states) {
                const decision = rules.decideNextToken(scores, state.generated, state.isFirst, TimestampsMode.WithTimestamps);
                const oracle = oracleDecide(scores.values, state.generated, state.isFirst, TimestampsMode.WithTimestamps, [123, 456]);

                expect(decision.token).toBe(oracle.token);
                expect(Math.abs(decision.logProbability - oracle.logProbability)).toBeLessThan(1e-4);
            }
        }
    });

    it('agrees in notimestamps mode', () => {
        const draw = mulberry32(11);
        const scores = randomScores('spiky', draw);
        const rules = makeRules([123]);

        for (const state of states) {
            const decision = rules.decideNextToken(scores, state.generated, state.isFirst, TimestampsMode.WithoutTimestamps);
            const oracle = oracleDecide(scores.values, state.generated, state.isFirst, TimestampsMode.WithoutTimestamps, [123]);

            expect(decision.token).toBe(oracle.token);
            expect(Math.abs(decision.logProbability - oracle.logProbability)).toBeLessThan(1e-4);
        }
    });
});

describe('NextTokenPicker native bridge', () => {
    it('delegates the pick to TiroDsp when the native module answers', () => {
        const dsp = { pickNextWhisperToken: jest.fn(() => new ChosenToken(200, -0.25)) } as unknown as TiroDsp;
        const logger = makeLogger();
        const rules = makeRules([], dsp, logger);
        const scores = makeScores({ 100: 4.0, 200: 5.0 });

        const decision = rules.decideNextToken(scores, [5, 50365], false, TimestampsMode.WithTimestamps);

        expect(decision.token).toBe(200);
        expect(decision.logProbability).toBe(-0.25);
        expect(dsp.pickNextWhisperToken).toHaveBeenCalledWith(
            scores.values,
            expect.any(TokenRule),
            new GrammarState(true, false, 50365, false, true),
        );
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('falls back to the TypeScript picker once when TiroDsp is unavailable', () => {
        const dsp = {
            pickNextWhisperToken: jest.fn(() => {
                throw new TiroDspUnavailableException('missing');
            }),
        } as unknown as TiroDsp;
        const logger = makeLogger();
        const rules = makeRules([], dsp, logger);
        const scores = makeScores({ 100: 10.0, 200: 3.0 });

        const first = rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps);
        const second = rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps);

        expect(first.token).toBe(100);
        expect(second.token).toBe(100);
        expect(dsp.pickNextWhisperToken).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
            '[NextTokenPicker] TiroDsp unavailable, falling back to the TypeScript token picker',
        );
    });

    it('surfaces a native rule failure as an AsrException', () => {
        const dsp = {
            pickNextWhisperToken: jest.fn(() => {
                throw new Error('Whisper decode step found no allowed token: the rules forbid the whole vocabulary');
            }),
        } as unknown as TiroDsp;
        const rules = makeRules([], dsp, makeLogger());
        const scores = makeScores({ 100: 4.0 });

        expect(() => rules.decideNextToken(scores, [5], false, TimestampsMode.WithTimestamps)).toThrow(AsrException);
    });
});
