import { AsrException } from '@/Exception';
import { WhisperFreeDecoder, WhisperLogitProcessors, WhisperSegment, WhisperSpecialTokens, WhisperTokenizer, WhisperTurboPrograms } from '@/InferenceModel/Asr';
import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';

const ENCODINGS_SHAPE = [1, 10, 16];
const CACHE_LENGTH = 256;
const LOGITS_SIZE = 51_000; // wide enough for every text, EOS and early timestamp id used below
const ARGMAX_LOGIT = 12;
const EOS_TOKEN = 50257;

const VOCAB: Record<string, number> = {
    '<pad>': 0,
    // byte-level BPE: the GPT-2 byte alphabet encodes a leading space as 'Ġ'
    'Ġpremiere': 300,
    'Ġphrase': 301,
    'Ġfin': 400,
};
const ADDED_TOKENS: Record<string, number> = { '<|0.00|>': 50365 };

const makeSpecialTokens = (): WhisperSpecialTokens =>
    new WhisperSpecialTokens(EOS_TOKEN, 50258, 50364, 50365, [], [220, EOS_TOKEN], 50, { fr: 50265 }, 50360);

const silence = (): Float32Array => new Float32Array(WhisperTurboPrograms.WAVEFORM_SAMPLES);

class FakeTensor implements ExecuTorchTensor {
    public constructor(
        public readonly shape: readonly number[],
        public readonly dtype: ExecuTorchDType,
        public data: Float32Array | BigInt64Array,
    ) {}

    public getData(destination: Float32Array | BigInt64Array): Float32Array | BigInt64Array {
        if (this.data instanceof Float32Array && destination instanceof Float32Array) {
            destination.set(this.data);
        }
        if (this.data instanceof BigInt64Array && destination instanceof BigInt64Array) {
            destination.set(this.data);
        }

        return destination;
    }

    public dispose(): void {}

    public write(values: number[]): void {
        this.data = Float32Array.from(values);
    }
}

class FakeBackend implements ExecuTorchBackend {
    public nbDecodeSteps = 0;
    public nbFillCalls = 0;
    public tokensToEmit: readonly number[] = [];

    private emissionIndex = 0;

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        const isEncoder = path.includes('encode');
        const outputSchema = isEncoder
            ? new Map([['forward', [tensorParameter('float32', ENCODINGS_SHAPE)]]])
            : new Map([
                  ['fill_cross_kv', []],
                  ['decode_step', [tensorParameter('float32', [1, 1, LOGITS_SIZE])]],
              ]);
        const inputSchema = isEncoder
            ? new Map<string, readonly ExecuTorchParameter[]>()
            : new Map([
                  [
                      'decode_step',
                      [
                          tensorParameter('int64', [1, 1]),
                          tensorParameter('int64', [1, 1]),
                          tensorParameter('float32', [CACHE_LENGTH]),
                          tensorParameter('float32', [CACHE_LENGTH]),
                      ],
                  ],
              ]);

        return new ExecuTorchProgram(
            path,
            inputSchema,
            outputSchema,
            new Map(),
            (methodName, inputs, outputs) => this.execute(methodName, inputs, outputs),
            () => undefined,
        );
    }

    public createTensor(dtype: ExecuTorchDType, shape: readonly number[], source?: Float32Array | BigInt64Array): ExecuTorchTensor {
        return new FakeTensor(
            shape,
            dtype,
            source ? (source instanceof Float32Array ? Float32Array.from(source) : BigInt64Array.from(source)) : new Float32Array(shape.reduce((product, size) => product * size, 1)),
        );
    }

    private execute(methodName: string, inputs: ExecuTorchTensor[], outputs: ExecuTorchTensor[]): void {
        if (methodName === 'fill_cross_kv') {
            this.nbFillCalls++;

            return;
        }
        if (methodName !== 'decode_step') {
            return;
        }

        this.nbDecodeSteps++;
        const expected = this.tokensToEmit[Math.min(this.emissionIndex, this.tokensToEmit.length - 1)] ?? 0;
        this.emissionIndex++;
        const logits = outputs[0] as FakeTensor;
        logits.write(new Array(LOGITS_SIZE).fill(0).map((value, index) => (index === expected ? ARGMAX_LOGIT : value)));
    }
}

const tensorParameter = (dtype: ExecuTorchDType, shape: readonly number[]): ExecuTorchParameter =>
    ExecuTorchParameter.tensor(dtype, shape.map(ExecuTorchDimension.constant));

const makeDecoder = async (backend: FakeBackend): Promise<WhisperFreeDecoder> => {
    const programs = new WhisperTurboPrograms(backend);
    await programs.load('/tmp/whisper-turbo-encode.pte', '/tmp/whisper-turbo-state.pte');

    return new WhisperFreeDecoder(
        programs,
        WhisperTokenizer.fromAssets(VOCAB, ADDED_TOKENS),
        makeSpecialTokens(),
        new WhisperLogitProcessors(makeSpecialTokens()),
    );
};

describe(WhisperFreeDecoder, () => {
    it('cuts the generated tokens into one segment per closed timestamp pair', async () => {
        const backend = new FakeBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50417, 400, EOS_TOKEN];
        const decoder = await makeDecoder(backend);

        const segments = decoder.decode(silence(), 'fr');

        expect(segments).toEqual([
            WhisperSegment.create(0, 1000, ' premiere phrase'),
            WhisperSegment.create(1040, WhisperFreeDecoder.WINDOW_MS, ' fin'),
        ]);
        expect(backend.nbFillCalls).toBe(1);
    });

    it('stops at the program cache cap and closes the trailing text at the window length', async () => {
        const backend = new FakeBackend();
        // a rotating vocabulary: never the same token 12 times in a row, so the
        // loop guard stays silent and the cache cap is what ends the run
        backend.tokensToEmit = [0, 0, 50365, ...Array.from({ length: 300 }, (_, index) => [300, 301, 400][index % 3])];
        const decoder = await makeDecoder(backend);

        const segments = decoder.decode(silence(), 'fr');

        expect(backend.nbDecodeSteps).toBe(3 + (CACHE_LENGTH - 3) - 1);
        expect(segments).toHaveLength(1);
        expect(segments[0].startMs).toBe(0);
        expect(segments[0].endMs).toBe(WhisperFreeDecoder.WINDOW_MS);
    });

    it('breaks a repetition loop instead of filling the whole cache', async () => {
        const backend = new FakeBackend();
        backend.tokensToEmit = [0, 0, 50365, ...new Array<string>(30).fill('').map(() => 300)];
        const decoder = await makeDecoder(backend);

        const segments = decoder.decode(silence(), 'fr');

        expect(backend.nbDecodeSteps).toBe(3 + WhisperFreeDecoder.REPEAT_LOOP_LIMIT);
        expect(segments).toHaveLength(1);
        expect(segments[0].text.split('premiere')).toHaveLength(WhisperFreeDecoder.REPEAT_LOOP_LIMIT + 1);
    });

    it('rejects samples outside [-1, 1]', async () => {
        const decoder = await makeDecoder(new FakeBackend());
        const waveform = silence();
        waveform[0] = 1.5;

        expect(() => decoder.decode(waveform, 'fr')).toThrow(AsrException);
    });

    it('rejects a waveform shorter than the frozen 30 s window', async () => {
        const decoder = await makeDecoder(new FakeBackend());

        expect(() => decoder.decode(new Float32Array(100), 'fr')).toThrow(AsrException);
    });
});
