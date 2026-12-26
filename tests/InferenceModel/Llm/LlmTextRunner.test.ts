import type { Model, nlp } from 'react-native-executorch';
import { LlmException } from '@/Exception';
import { LlmTextRunner } from '@/InferenceModel/Llm/LlmTextRunner';

const mockValidateSpec = jest.fn();
const mockSample = jest.fn();
const mockTensor = jest.fn();

jest.mock('react-native-executorch', () => ({
    llm: { sample: (...args: unknown[]) => mockSample(...args) },
    schema: {
        DynamicDim: (symbol: string) => ({ kind: 'dynamic', symbol }),
        f32: (...shape: unknown[]) => ({ dtype: 'float32', kind: 'Tensor', shape }),
        i64: (...shape: unknown[]) => ({ dtype: 'int64', kind: 'Tensor', shape }),
        method: (name: string, inputs: unknown[], outputs: unknown[]) => ({
            [name]: { inputs, outputs, runtimeConstraints: [] },
        }),
        validateSpec: (...args: unknown[]) => mockValidateSpec(...args),
    },
    tensor: (...args: unknown[]) => mockTensor(...args),
}));

const MODEL_PATH = '/Documents/models/llm-gemma4-e2b/model.pte';
const TOKENIZER_PATH = '/Documents/models/llm-gemma4-e2b/tokenizer.json';
const EOS_TOKEN = 1;
const VOCAB_SIZE = 100;
const MAX_SEQUENCE_LENGTH = 512;
const MAX_CONTEXT_LENGTH = 4_096;

interface FakeTensor {
    data: Float32Array | BigInt64Array | undefined;
    dispose: jest.Mock;
    dtype: string;
    getData: jest.Mock;
    setData: jest.Mock;
    shape: number[];
}

interface FakeModel {
    dispose: jest.Mock;
    execute: jest.Mock;
    executeAsync: jest.Mock;
    path: string;
    schema: unknown;
}

interface FakeTokenizer {
    decode: jest.Mock;
    dispose: jest.Mock;
    encode: jest.Mock;
    getVocabSize: jest.Mock;
    idToToken: jest.Mock;
    path: string;
    tokenToId: jest.Mock;
    tryDecode: jest.Mock;
}

const SPEC_MATCH = {
    dim: jest.fn(),
    dims: {
        any: jest.fn(),
        constant: jest.fn(() => [VOCAB_SIZE]),
        dynamic: jest.fn(),
        enum: jest.fn(),
        range: jest.fn(() => [{ max: MAX_SEQUENCE_LENGTH, min: 1, step: 1 }]),
    },
    variant: 'text',
};

function makeFakeTensor(dtype: string, shape: number[], data?: Float32Array | BigInt64Array): FakeTensor {
    const fake: FakeTensor = {
        data,
        dispose: jest.fn(),
        dtype,
        getData: jest.fn(),
        setData: jest.fn((source: Float32Array | BigInt64Array) => {
            fake.data = source;
        }),
        shape,
    };

    return fake;
}

function makeModel(overrides: { executeAsync?: jest.Mock; maxContextLength?: number; useKvCache?: boolean } = {}): FakeModel {
    const maxContextLength = overrides.maxContextLength ?? MAX_CONTEXT_LENGTH;
    const useKvCache = overrides.useKvCache ?? true;
    const execute = jest.fn((methodName: string): unknown[] => {
        if (methodName === 'get_max_context_len') {
            return [maxContextLength];
        }
        if (methodName === 'use_kv_cache') {
            return [useKvCache];
        }
        if (methodName === 'get_eos_ids') {
            return [EOS_TOKEN];
        }

        return [];
    });

    return {
        dispose: jest.fn(),
        execute,
        executeAsync: overrides.executeAsync ?? jest.fn().mockResolvedValue(undefined),
        path: MODEL_PATH,
        schema: { forward: {}, get_max_context_len: {} },
    };
}

function makeTokenizer(options: { decodedPieces?: Record<number, string>; encoded?: readonly number[] } = {}): FakeTokenizer {
    const encoded = options.encoded ?? [10, 11];
    const pieces = options.decodedPieces ?? { 7: 'Bon', 8: 'jour' };

    return {
        decode: jest.fn(),
        dispose: jest.fn(),
        encode: jest.fn(() => Int32Array.from(encoded)),
        getVocabSize: jest.fn(() => VOCAB_SIZE),
        idToToken: jest.fn(),
        path: TOKENIZER_PATH,
        tokenToId: jest.fn(),
        tryDecode: jest.fn((tokens: Int32Array) => Array.from(tokens, (token) => pieces[token] ?? '?').join('')),
    };
}

function makeRunner(
    model: FakeModel = makeModel(),
    tokenizer: FakeTokenizer = makeTokenizer(),
): { model: FakeModel; runner: LlmTextRunner; tokenizer: FakeTokenizer } {
    return {
        model,
        runner: new LlmTextRunner(model as unknown as Model, tokenizer as unknown as nlp.Tokenizer),
        tokenizer,
    };
}

const executeAsyncCalls = (model: FakeModel): unknown[][] => model.executeAsync.mock.calls as unknown[][];

/** Snapshots the inputs at call time: the decode loop reuses its token and
 * position tensors across steps. */
function makeRecordingExecuteAsync(): {
    calls: Array<{ inputs: Array<{ data?: Float32Array | BigInt64Array; shape: number[] }>; method: string }>;
    executeAsync: jest.Mock;
} {
    const calls: Array<{ inputs: Array<{ data?: Float32Array | BigInt64Array; shape: number[] }>; method: string }> = [];
    const executeAsync = jest.fn((method: string, inputs: FakeTensor[]) => {
        calls.push({ inputs: inputs.map((tensor) => ({ data: tensor.data?.slice(), shape: tensor.shape })), method });

        return Promise.resolve();
    });

    return { calls, executeAsync };
}

describe(LlmTextRunner, () => {
    beforeEach(() => {
        mockSample.mockReset();
        mockValidateSpec.mockReset();
        mockValidateSpec.mockReturnValue(SPEC_MATCH);
        mockTensor.mockReset();
        mockTensor.mockImplementation((dtype: string, shape: number[], data?: Float32Array | BigInt64Array) =>
            makeFakeTensor(dtype, shape, data),
        );
        mockSample.mockReturnValue(7);
    });

    it('validates the model against the text forward spec and reads its metadata', () => {
        const model = makeModel();
        const tokenizer = makeTokenizer();

        const runner = new LlmTextRunner(model as unknown as Model, tokenizer as unknown as nlp.Tokenizer);

        expect(mockValidateSpec).toHaveBeenCalledWith(model.schema, {
            text: expect.objectContaining({ forward: expect.anything() }),
        });
        expect(model.execute).toHaveBeenCalledWith('get_max_context_len', [], []);
        expect(model.execute).toHaveBeenCalledWith('use_kv_cache', [], []);
        expect(model.execute).toHaveBeenCalledWith('get_eos_ids', [], []);
        expect(mockTensor).toHaveBeenCalledWith('float32', [1, VOCAB_SIZE]);
        expect(runner.getKvCacheState()).toEqual({
            maxContextLen: MAX_CONTEXT_LENGTH,
            pos: 0,
            remainingTokens: MAX_CONTEXT_LENGTH,
            usageRatio: 0,
        });
    });

    it('refuses a model that does not match the text forward spec', () => {
        mockValidateSpec.mockImplementation(() => {
            throw new Error('Spec mismatch');
        });

        expect(() => makeRunner()).toThrow('Spec mismatch');
    });

    it('refuses a context shorter than the sequence chunk', () => {
        expect(() => makeRunner(makeModel({ maxContextLength: MAX_SEQUENCE_LENGTH - 1 }))).toThrow(LlmException);
    });

    it('refuses a context length that is not an integer', () => {
        expect(() => makeRunner(makeModel({ maxContextLength: MAX_CONTEXT_LENGTH + 0.5 }))).toThrow(LlmException);
    });

    it('refuses a model without a KV cache', () => {
        expect(() => makeRunner(makeModel({ useKvCache: false }))).toThrow(LlmException);
    });

    it('prefills in chunks of the sequence length and decodes one native step per token', async () => {
        const encoded = Array.from({ length: MAX_SEQUENCE_LENGTH + 3 }, (_, index) => index + 2);
        const tokenizer = makeTokenizer({ encoded });
        const recorded = makeRecordingExecuteAsync();
        const { runner } = makeRunner(makeModel({ executeAsync: recorded.executeAsync }), tokenizer);
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(8).mockReturnValueOnce(EOS_TOKEN);

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 });

        const calls = recorded.calls;
        expect(calls).toHaveLength(4);
        expect(calls.every((call) => call.method === 'forward')).toBe(true);
        expect(calls[0].inputs[0].shape).toEqual([1, MAX_SEQUENCE_LENGTH]);
        expect(calls[0].inputs[1].data).toEqual(BigInt64Array.of(0n));
        expect(calls[1].inputs[0].shape).toEqual([1, 3]);
        expect(calls[1].inputs[1].data).toEqual(BigInt64Array.of(BigInt(MAX_SEQUENCE_LENGTH)));
        expect(calls[2].inputs[0].data).toEqual(BigInt64Array.of(7n));
        expect(calls[2].inputs[1].data).toEqual(BigInt64Array.of(BigInt(MAX_SEQUENCE_LENGTH + 3)));
        expect(calls[3].inputs[0].data).toEqual(BigInt64Array.of(8n));
        expect(stats.prefill.numTokens).toBe(MAX_SEQUENCE_LENGTH + 3);
        expect(stats.numTokens).toBe(2);
        expect(stats.prefill.tokensPerSecond).toBeGreaterThanOrEqual(0);
        expect(runner.getKvCacheState().pos).toBe(MAX_SEQUENCE_LENGTH + 5);
        expect(tokenizer.encode).toHaveBeenCalledWith('bonjour');
    });

    it('stops on the end-of-sequence token without executing it', async () => {
        const { model, runner } = makeRunner();
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(EOS_TOKEN);

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 });

        expect(stats.numTokens).toBe(1);
        expect(executeAsyncCalls(model)).toHaveLength(2);
        expect(mockSample).toHaveBeenCalledTimes(2);
    });

    it('honours maxNewTokens', async () => {
        const { model, runner } = makeRunner();
        mockSample.mockReturnValue(7);

        const stats = await runner.generate('bonjour', { maxNewTokens: 3 });

        expect(stats.numTokens).toBe(3);
        expect(executeAsyncCalls(model)).toHaveLength(4);
        expect(mockSample).toHaveBeenCalledTimes(3);
    });

    it('samples each token with the configured options and a seed that advances per token', async () => {
        const { runner } = makeRunner();
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(8).mockReturnValueOnce(EOS_TOKEN);

        await runner.generate('bonjour', { maxNewTokens: 10, seed: 41, temperature: 0.3, topK: 64, topP: 0.95 });

        expect(mockSample.mock.calls[0][2]).toEqual(
            expect.objectContaining({ seed: 41, temperature: 0.3, topK: 64, topP: 0.95 }),
        );
        expect(mockSample.mock.calls[1][2]).toEqual(expect.objectContaining({ seed: 42 }));
        expect(mockSample.mock.calls[0][1]).toEqual(
            expect.objectContaining({ generatedTokens: Int32Array.of(), stopTokenIds: [EOS_TOKEN] }),
        );
        expect(mockSample.mock.calls[1][1]).toEqual(
            expect.objectContaining({ generatedTokens: Int32Array.of(7) }),
        );
    });

    it('ignores the end-of-sequence tokens when configured to', async () => {
        const { runner } = makeRunner();
        mockSample.mockReturnValueOnce(EOS_TOKEN).mockReturnValueOnce(7).mockReturnValueOnce(7);

        const stats = await runner.generate('bonjour', { ignoreEos: true, maxNewTokens: 2 });

        expect(stats.numTokens).toBe(2);
        expect(mockSample.mock.calls[0][1]).toEqual(expect.objectContaining({ stopTokenIds: [] }));
    });

    it('streams decoded tokens through onToken', async () => {
        const { runner } = makeRunner();
        const tokens: string[] = [];
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(8).mockReturnValueOnce(EOS_TOKEN);

        await runner.generate('bonjour', { maxNewTokens: 10 }, (token) => {
            tokens.push(token);
        });

        expect(tokens).toEqual(['Bon', 'jour']);
    });

    it('keeps an incomplete piece pending until the next token completes it', async () => {
        const tokenizer = makeTokenizer({ decodedPieces: { 7: 'é' } });
        tokenizer.tryDecode.mockImplementation((tokens: Int32Array) =>
            tokens.length === 1 && tokens[0] === 7 ? undefined : Array.from(tokens, () => 'é').join(''),
        );
        const { runner } = makeRunner(makeModel(), tokenizer);
        const tokens: string[] = [];
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(7).mockReturnValueOnce(EOS_TOKEN);

        await runner.generate('bonjour', { maxNewTokens: 10 }, (token) => {
            tokens.push(token);
        });

        expect(tokens).toEqual(['éé']);
    });

    it('re-decodes the pending tokens alone when the decoder rewrites the streamed prefix', async () => {
        const tokenizer = makeTokenizer();
        tokenizer.tryDecode.mockImplementation((tokens: Int32Array) => {
            if (tokens.length === 1) {
                return tokens[0] === 7 ? 'head' : undefined;
            }

            return tokens.length === 2 ? 'tail' : 'rewritten';
        });
        const { runner } = makeRunner(makeModel(), tokenizer);
        const tokens: string[] = [];
        mockSample
            .mockReturnValueOnce(7)
            .mockReturnValueOnce(8)
            .mockReturnValueOnce(9)
            .mockReturnValueOnce(EOS_TOKEN);

        await runner.generate('bonjour', { maxNewTokens: 10 }, (token) => {
            tokens.push(token);
        });

        expect(tokens).toEqual(['head', 'tail']);
    });

    it('stops on EOS before streaming it', async () => {
        const { runner } = makeRunner();
        const onToken = jest.fn();
        mockSample.mockReturnValueOnce(EOS_TOKEN);

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 }, onToken);

        expect(stats.numTokens).toBe(0);
        expect(onToken).not.toHaveBeenCalled();
    });

    it('lets the event loop run a timer between two native steps', async () => {
        const executeAsync = jest.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 1)));
        const { runner } = makeRunner(makeModel({ executeAsync }));
        mockSample.mockReturnValue(7);
        let isGenerationDone = false;
        let hasTimerRunDuringGeneration = false;
        const generating = runner.generate('bonjour', { maxNewTokens: 3 }).then((stats) => {
            isGenerationDone = true;

            return stats;
        });
        setTimeout(() => {
            hasTimerRunDuringGeneration = !isGenerationDone;
        }, 0);

        await generating;

        expect(hasTimerRunDuringGeneration).toBe(true);
    });

    it('stops decoding at the next completed step when asked to stop', async () => {
        let nbCalls = 0;
        const holder: { runner: LlmTextRunner | null } = { runner: null };
        const executeAsync = jest.fn(() => {
            nbCalls += 1;
            if (nbCalls === 2) {
                holder.runner?.stop();
            }

            return Promise.resolve();
        });
        const { model, runner } = makeRunner(makeModel({ executeAsync }));
        holder.runner = runner;
        mockSample.mockReturnValue(7);

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 });

        expect(stats.numTokens).toBe(1);
        expect(mockSample).toHaveBeenCalledTimes(1);
        expect(executeAsyncCalls(model)).toHaveLength(2);
    });

    it('stops prefilling at the next chunk when asked to stop', async () => {
        const encoded = Array.from({ length: MAX_SEQUENCE_LENGTH + 3 }, (_, index) => index + 2);
        const holder: { runner: LlmTextRunner | null } = { runner: null };
        const executeAsync = jest.fn(() => {
            holder.runner?.stop();

            return Promise.resolve();
        });
        const { runner } = makeRunner(makeModel({ executeAsync }), makeTokenizer({ encoded }));
        holder.runner = runner;

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 });

        expect(stats.prefill.numTokens).toBe(MAX_SEQUENCE_LENGTH);
        expect(stats.numTokens).toBe(0);
    });

    it('ignores a stop requested before the generation starts', async () => {
        const { runner } = makeRunner();
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(EOS_TOKEN);
        runner.stop();

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 });

        expect(stats.numTokens).toBe(1);
    });

    it('leaves the KV position on the last completed step when a native step is rejected', async () => {
        const executeAsync = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('ResourceBusy'));
        const { runner } = makeRunner(makeModel({ executeAsync }));
        mockSample.mockReturnValue(7);

        await expect(runner.generate('bonjour', { maxNewTokens: 10 })).rejects.toThrow('ResourceBusy');
        expect(runner.getKvCacheState().pos).toBe(2);
    });

    it('refuses a prompt that overflows the context window', async () => {
        const encoded = Array.from({ length: MAX_CONTEXT_LENGTH + 1 }, (_, index) => index + 2);
        const { runner } = makeRunner(makeModel(), makeTokenizer({ encoded }));

        await expect(runner.generate('bonjour')).rejects.toBeInstanceOf(LlmException);
    });

    it('decodes nothing when the prefill fills the whole context', async () => {
        const encoded = Array.from({ length: MAX_CONTEXT_LENGTH }, (_, index) => index + 2);
        const { runner } = makeRunner(makeModel(), makeTokenizer({ encoded }));

        const stats = await runner.generate('bonjour', { maxNewTokens: 10 });

        expect(stats.prefill.numTokens).toBe(MAX_CONTEXT_LENGTH);
        expect(stats.numTokens).toBe(0);
        expect(mockSample).not.toHaveBeenCalled();
    });

    it('refuses an invalid prefill chunk length', async () => {
        const { runner } = makeRunner();

        await expect(runner.generate('bonjour', { prefillLen: 0 })).rejects.toBeInstanceOf(LlmException);
        await expect(runner.generate('bonjour', { prefillLen: MAX_SEQUENCE_LENGTH + 1 })).rejects.toBeInstanceOf(LlmException);
        await expect(runner.generate('bonjour', { prefillLen: 1.5 })).rejects.toBeInstanceOf(LlmException);
    });

    it('resets the KV position to zero or to an earlier position', async () => {
        const { runner } = makeRunner();
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(8).mockReturnValueOnce(EOS_TOKEN);
        await runner.generate('bonjour', { maxNewTokens: 10 });

        runner.reset(3);
        expect(runner.getKvCacheState().pos).toBe(3);
        runner.reset();
        expect(runner.getKvCacheState().pos).toBe(0);
    });

    it('refuses a reset position outside the written cache', () => {
        const { runner } = makeRunner();

        expect(() => runner.reset(-1)).toThrow(LlmException);
        expect(() => runner.reset(1)).toThrow(LlmException);
    });

    it('reports the remaining context and usage ratio', async () => {
        const { runner } = makeRunner();
        mockSample.mockReturnValueOnce(7).mockReturnValueOnce(EOS_TOKEN);
        await runner.generate('bonjour', { maxNewTokens: 10 });

        const state = runner.getKvCacheState();
        expect(state.pos).toBe(3);
        expect(state.remainingTokens).toBe(MAX_CONTEXT_LENGTH - 3);
        expect(state.usageRatio).toBeCloseTo(3 / MAX_CONTEXT_LENGTH);
    });

    it('disposes the model, the logits and the tokenizer', () => {
        const { model, runner, tokenizer } = makeRunner();
        const logits = mockTensor.mock.results[0].value as FakeTensor;

        runner.dispose();

        expect(model.dispose).toHaveBeenCalledTimes(1);
        expect(logits.dispose).toHaveBeenCalledTimes(1);
        expect(tokenizer.dispose).toHaveBeenCalledTimes(1);
    });

    it('disposes the per-call tensors even when a step is rejected', async () => {
        const executeAsync = jest.fn().mockRejectedValue(new Error('ResourceBusy'));
        const { runner } = makeRunner(makeModel({ executeAsync }));

        await expect(runner.generate('bonjour', { maxNewTokens: 10 })).rejects.toThrow('ResourceBusy');

        for (const result of mockTensor.mock.results) {
            if (result.value !== mockTensor.mock.results[0].value) {
                expect((result.value as FakeTensor).dispose).toHaveBeenCalled();
            }
        }
    });
});
