import type { Model, nlp, Tensor } from 'react-native-executorch';
import { llm, schema, tensor } from 'react-native-executorch';
import { LlmException } from '@/Exception';

/**
 * LlmTextRunner - the asynchronous counterpart of the library's text LLM
 * runner: same forward spec, same chunked prefill and decoding loop, but every
 * native step awaits Model.executeAsync so the JS thread keeps breathing.
 * Only loaded through the dynamic import in LlmRunnerLoader.
 */
export class LlmTextRunner {
    private static readonly SKIP_SPECIAL_TOKENS = false;

    private readonly eosIds: readonly number[];
    private isCancelled = false;
    private readonly logits: Tensor;
    private readonly maxContextLength: number;
    private readonly maxSequenceLength: number;
    private position = 0;

    public constructor(
        private readonly model: Model,
        private readonly tokenizer: nlp.Tokenizer,
    ) {
        const match = schema.validateSpec(model.schema, { text: LlmTextRunner.buildTextSpec() });
        const [vocabSize] = match.dims.constant('vocabSize');
        const [sequenceLengthRange] = match.dims.range('seqLen');
        this.maxSequenceLength = sequenceLengthRange.max;

        const [maxContextLength] = model.execute('get_max_context_len', [], []) as [number];
        if (!Number.isInteger(maxContextLength) || maxContextLength < this.maxSequenceLength) {
            throw new LlmException(
                `The LLM context length (${maxContextLength}) must be an integer >= its sequence chunk (${this.maxSequenceLength})`,
            );
        }
        this.maxContextLength = maxContextLength;
        if (model.execute('use_kv_cache', [], [])[0] !== true) {
            throw new LlmException('The LLM must enable its KV cache');
        }
        this.eosIds = model.execute('get_eos_ids', [], []) as number[];
        this.logits = tensor('float32', [1, vocabSize]);
    }

    public dispose(): void {
        this.model.dispose();
        this.logits.dispose();
        this.tokenizer.dispose();
    }

    /** Generates one reply: chunked prefill, then one native worker step per
     * decoded token. A rejected step (ResourceBusy) leaves the KV position on
     * the last completed step, and the next reset() starts from zero again. */
    public async generate(
        prompt: string,
        config?: llm.LLMGenerationConfig,
        onToken?: (token: string) => void,
    ): Promise<llm.LLMGenerationStats> {
        this.isCancelled = false;
        const prefillStats = await this.prefill(prompt, config);
        const generateStartMs = Date.now();
        const nbTokens = await this.decode(config, onToken);
        const durationMs = Date.now() - generateStartMs;
        const tokensPerSecond = durationMs > 0 ? (nbTokens / durationMs) * 1000 : 0;

        return { durationMs, numTokens: nbTokens, prefill: prefillStats, tokensPerSecond };
    }

    public getKvCacheState(): llm.LLMKVCacheState {
        return {
            maxContextLen: this.maxContextLength,
            pos: this.position,
            remainingTokens: this.maxContextLength - this.position,
            usageRatio: this.position / this.maxContextLength,
        };
    }

    public reset(targetPosition?: number): void {
        if (targetPosition !== undefined && (targetPosition < 0 || targetPosition > this.position)) {
            throw new LlmException(`The KV cache reset position (${targetPosition}) must be in [0, ${this.position}]`);
        }
        this.position = targetPosition ?? 0;
    }

    /** Stops the running loop at the next awaited step: the decode token in
     * flight finishes, the prefill chunk in flight finishes. */
    public stop(): void {
        this.isCancelled = true;
    }

    private static buildTextSpec(): Record<string, schema.MethodSpec<schema.SymbolicDim>> {
        return {
            ...schema.method(
                'forward',
                [schema.i64(1, schema.DynamicDim('seqLen')), schema.i64(1)],
                [schema.f32(1, 'vocabSize')],
            ),
            ...schema.method('get_max_seq_len', [], [{ kind: 'Int' }]),
            ...schema.method('get_max_context_len', [], [{ kind: 'Int' }]),
            ...schema.method('get_vocab_size', [], [{ kind: 'Int' }]),
            ...schema.method('use_kv_cache', [], [{ kind: 'Bool' }]),
            ...schema.method('enable_dynamic_shape', [], [{ kind: 'Bool' }]),
        };
    }

    private async decode(
        config?: llm.LLMGenerationConfig,
        onToken?: (token: string) => void,
    ): Promise<number> {
        const tokenTensor = tensor('int64', [1, 1]);
        const positionTensor = tensor('int64', [1]);
        try {
            return await this.runDecodeLoop(tokenTensor, positionTensor, config, onToken);
        } finally {
            tokenTensor.dispose();
            positionTensor.dispose();
        }
    }

    private decodeStreamed(previous: Int32Array | undefined, pending: Int32Array): string | undefined {
        if (previous === undefined || previous.length === 0) {
            return this.tokenizer.tryDecode(pending, LlmTextRunner.SKIP_SPECIAL_TOKENS);
        }
        const prefix = this.tokenizer.tryDecode(previous, LlmTextRunner.SKIP_SPECIAL_TOKENS);
        const joined = new Int32Array(previous.length + pending.length);
        joined.set(previous);
        joined.set(pending, previous.length);
        const text = this.tokenizer.tryDecode(joined, LlmTextRunner.SKIP_SPECIAL_TOKENS);
        if (text === undefined) {
            return undefined;
        }
        if (prefix === undefined || !text.startsWith(prefix)) {
            return this.tokenizer.tryDecode(pending, LlmTextRunner.SKIP_SPECIAL_TOKENS);
        }

        return text.slice(prefix.length);
    }

    private emitStreamedToken(
        onToken: ((token: string) => void) | undefined,
        generatedTokens: readonly number[],
        streamed: { lastGroup: Int32Array | undefined; nbStreamedTokens: number },
    ): void {
        if (onToken === undefined) {
            return;
        }
        const pendingTokens = Int32Array.from(generatedTokens.slice(streamed.nbStreamedTokens));
        const text = this.decodeStreamed(streamed.lastGroup, pendingTokens);
        if (text === undefined) {
            return;
        }
        streamed.nbStreamedTokens = generatedTokens.length;
        streamed.lastGroup = pendingTokens;
        onToken(text);
    }

    private async executeToken(
        tokenTensor: Tensor,
        positionTensor: Tensor,
        token: number,
        position: number,
    ): Promise<void> {
        tokenTensor.setData(BigInt64Array.of(BigInt(token)));
        positionTensor.setData(BigInt64Array.of(BigInt(position)));
        await this.model.executeAsync('forward', [tokenTensor, positionTensor], [this.logits]);
    }

    private isDecodeAllowed(nbTokens: number, maxNewTokens: number, currentPosition: number): boolean {
        return nbTokens < maxNewTokens && !this.isCancelled && currentPosition < this.maxContextLength;
    }

    private async prefill(prompt: string, config?: llm.LLMGenerationConfig): Promise<llm.LLMPrefillStats> {
        const chunkLength = config?.prefillLen ?? this.maxSequenceLength;
        if (!Number.isInteger(chunkLength) || chunkLength < 1 || chunkLength > this.maxSequenceLength) {
            throw new LlmException(
                `The prefill chunk length (${chunkLength}) must be an integer in [1, ${this.maxSequenceLength}]`,
            );
        }
        const startedAtMs = Date.now();
        const startPosition = this.position;
        const tokens = this.tokenizer.encode(prompt);
        let offset = 0;
        while (offset < tokens.length && !this.isCancelled) {
            const sequenceLength = Math.min(tokens.length - offset, chunkLength);
            const chunk = tokens.subarray(offset, offset + sequenceLength);
            if (startPosition + offset + sequenceLength > this.maxContextLength) {
                throw new LlmException(
                    `The prompt exceeds the LLM context (${startPosition + offset + sequenceLength} > ${this.maxContextLength})`,
                );
            }
            const tokenTensor = tensor(
                'int64',
                [1, sequenceLength],
                BigInt64Array.from(chunk, (token) => BigInt(token)),
            );
            const positionTensor = tensor('int64', [1], BigInt64Array.of(BigInt(startPosition + offset)));
            try {
                await this.model.executeAsync('forward', [tokenTensor, positionTensor], [this.logits]);
            } finally {
                tokenTensor.dispose();
                positionTensor.dispose();
            }
            this.position = startPosition + offset + sequenceLength;
            offset += sequenceLength;
        }
        const durationMs = Date.now() - startedAtMs;
        const tokensPerSecond = durationMs > 0 ? (offset / durationMs) * 1000 : 0;

        return { durationMs, numTokens: offset, tokensPerSecond };
    }

    private async runDecodeLoop(
        tokenTensor: Tensor,
        positionTensor: Tensor,
        config?: llm.LLMGenerationConfig,
        onToken?: (token: string) => void,
    ): Promise<number> {
        const generatedTokens: number[] = [];
        const maxNewTokens = config?.maxNewTokens ?? Number.POSITIVE_INFINITY;
        const stopTokenIds: readonly number[] = config?.ignoreEos ? [] : this.eosIds;
        const streamed: { lastGroup: Int32Array | undefined; nbStreamedTokens: number } = {
            lastGroup: undefined,
            nbStreamedTokens: 0,
        };
        let nbTokens = 0;
        let currentPosition = this.position;
        while (this.isDecodeAllowed(nbTokens, maxNewTokens, currentPosition)) {
            const nextToken = this.sampleNextToken(generatedTokens, nbTokens, stopTokenIds, config);
            if (stopTokenIds.includes(nextToken)) {
                break;
            }
            generatedTokens.push(nextToken);
            this.emitStreamedToken(onToken, generatedTokens, streamed);
            await this.executeToken(tokenTensor, positionTensor, nextToken, currentPosition);
            nbTokens += 1;
            currentPosition += 1;
            this.position = currentPosition;
        }

        return nbTokens;
    }

    private sampleNextToken(
        generatedTokens: readonly number[],
        nbTokens: number,
        stopTokenIds: readonly number[],
        config?: llm.LLMGenerationConfig,
    ): number {
        const samplingContext: llm.SamplingContext = {
            generatedTokens: Int32Array.from(generatedTokens),
            stopTokenIds,
        };
        const seed = config?.seed === undefined ? undefined : (config.seed + nbTokens) % 2 ** 32;

        return llm.sample(this.logits, samplingContext, { ...config, seed });
    }
}
