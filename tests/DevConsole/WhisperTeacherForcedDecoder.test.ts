import { WhisperTeacherForcedDecoder } from '@/DevConsole/Benchmark/WhisperTeacherForcedDecoder';
import type { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException } from '@/Exception';
import { TimestampsMode, NextTokenRules, WhisperModelSettings } from '@/InferenceModel/Asr';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';
import type { ExecuTorchBackend, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import type { ExecuTorchDType } from '@/InferenceModel/ExecuTorch/ExecuTorchProgramSchema';

const NB_WAVEFORM_SAMPLES = WhisperTeacherForcedDecoder.NB_WAVEFORM_SAMPLES;
const ENCODINGS_SHAPE = [1, 10, 16];
const KV_CROSS_SHAPE = [2, 2, 1, 2, 10, 4];
const CACHE_LENGTH = 8;
const LOGITS_SIZE = 51_000; // wide enough for the reference token ids used below
const EOS_TOKEN = 50257;

const PROMPT = [100, 101, 102, 103];
const TIMESTAMPS_PROMPT = [100, 101, 102];
const REFERENCE = [...PROMPT, 200, 201, EOS_TOKEN];
// the fake backend spikes the expected token well above the rest: with a small
// spike (e.g. 5) the timestamp region mass (~635 zero-logit tokens) beats one
// text token and the HF gate masks every text prediction in timestamps mode
const ARGMAX_LOGIT = 12;

class FakeTensor implements ExecuTorchTensor {
    public disposeCount = 0;

    public constructor(
        public readonly shape: readonly number[],
        public readonly dtype: ExecuTorchDType,
        public data: Float32Array | BigInt64Array,
    ) {}

    public getData(destination: Float32Array | BigInt64Array): Float32Array | BigInt64Array {
        if (this.data instanceof Float32Array && destination instanceof Float32Array) {
            destination.set(this.data);
        } else if (this.data instanceof BigInt64Array && destination instanceof BigInt64Array) {
            destination.set(this.data);
        } else {
            throw new Error(`FakeTensor dtype mismatch: source is ${this.data.constructor.name}`);
        }

        return destination;
    }

    public write(values: number[]): void {
        if (this.data instanceof Float32Array) {
            this.data = Float32Array.from(values);
        } else {
            this.data = BigInt64Array.from(values.map((value) => BigInt(value)));
        }
    }

    public dispose(): void {
        this.disposeCount++;
    }

    public get isDisposed(): boolean {
        return this.disposeCount > 0;
    }
}

interface StepCall {
    readonly tokens: number[];
    readonly positions: number[];
    readonly writeMasks: Float32Array[];
    readonly activeMasks: Float32Array[];
}

class FakeBackend implements ExecuTorchBackend {
    public createdTensors: FakeTensor[] = [];
    public loadedPrograms: ExecuTorchProgram[] = [];
    public nbFillCalls = 0;
    public readonly stepCalls: StepCall = { tokens: [], positions: [], writeMasks: [], activeMasks: [] };
    public seeks: number[] = [];
    public argmaxByStep: number[] = [];

    public constructor(private readonly stateSchemaOverride: ReadonlyMap<string, readonly ExecuTorchParameter[]> = stateSchema()) {}

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        const isEncoder = path.includes('encode');
        const outputSchema = isEncoder ? encoderSchema() : this.stateSchemaOverride;
        const inputSchema = isEncoder ? new Map() : stateInputSchema();
        const program = new ExecuTorchProgram(
            path,
            inputSchema,
            outputSchema,
            new Map([['forward', ['xnnpack']]]),
            null,
            (methodName, inputs, outputs) => this.execute(path, methodName, inputs, outputs),
            () => undefined,
        );
        this.loadedPrograms.push(program);

        return program;
    }

    public createTensor(dtype: ExecuTorchDType, shape: readonly number[], source?: Float32Array | BigInt64Array): ExecuTorchTensor {
        const tensor = new FakeTensor(
            shape,
            dtype,
            source ? (source instanceof Float32Array ? Float32Array.from(source) : BigInt64Array.from(source)) : new Float32Array(shape.reduce((product, size) => product * size, 1)),
        );
        this.createdTensors.push(tensor);

        return tensor;
    }

    private execute(
        path: string,
        methodName: string,
        inputs: ExecuTorchTensor[],
        outputs: ExecuTorchTensor[],
    ): unknown {
        if (methodName === 'forward') {
            const seek = inputs[1] as FakeTensor;
            this.seeks.push(Number(seek.data[0]));

            return undefined;
        }
        if (methodName === 'fill_cross_kv') {
            this.nbFillCalls++;

            return undefined;
        }

        const token = inputs[0] as FakeTensor;
        const position = inputs[1] as FakeTensor;
        this.stepCalls.tokens.push(Number(token.data[0]));
        this.stepCalls.positions.push(Number(position.data[0]));
        this.stepCalls.writeMasks.push(Float32Array.from(((inputs[2] as FakeTensor).data as Float32Array).slice()));
        this.stepCalls.activeMasks.push(Float32Array.from(((inputs[3] as FakeTensor).data as Float32Array).slice()));

        const logits = outputs[0] as FakeTensor;
        const expected = this.argmaxByStep.shift() ?? 0;
        logits.write(new Array(LOGITS_SIZE).fill(0).map((value, index) => (index === expected ? ARGMAX_LOGIT : value)));

        return undefined;
    }
}

const tensorParameter = (dtype: ExecuTorchDType, shape: readonly number[]): ExecuTorchParameter =>
    ExecuTorchParameter.tensor(dtype, shape.map(ExecuTorchDimension.constant));

const encoderSchema = (): ReadonlyMap<string, readonly ExecuTorchParameter[]> =>
    new Map([['forward', [tensorParameter('float32', ENCODINGS_SHAPE)]]]);

const stateInputSchema = (): ReadonlyMap<string, readonly ExecuTorchParameter[]> =>
    new Map([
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

const stateSchema = (): ReadonlyMap<string, readonly ExecuTorchParameter[]> =>
    new Map([
        ['fill_cross_kv', []],
        ['decode_step', [tensorParameter('float32', [1, 1, LOGITS_SIZE])]],
    ]);

const legacyStateSchemaWithKvOutput = (): ReadonlyMap<string, readonly ExecuTorchParameter[]> =>
    new Map([
        ['fill_cross_kv', [tensorParameter('float32', KV_CROSS_SHAPE)]],
        ['decode_step', [tensorParameter('float32', [1, 1, LOGITS_SIZE])]],
    ]);

const createDecoder = (backend: FakeBackend, suppressTokens: readonly number[] = []): WhisperTeacherForcedDecoder => {
    const modelSettings = new WhisperModelSettings(
        EOS_TOKEN,
        50258,
        50364,
        50365,
        suppressTokens,
        [220, EOS_TOKEN],
        50,
        { fr: 50265 },
        50360,
    );

    return new WhisperTeacherForcedDecoder(
        backend,
        { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger,
        new NextTokenRules(modelSettings),
    );
};

const loadDecoder = async (backend: FakeBackend, suppressTokens: readonly number[] = []): Promise<WhisperTeacherForcedDecoder> => {
    const decoder = createDecoder(backend, suppressTokens);
    await decoder.load('/tmp/encode.pte', '/tmp/state.pte');

    return decoder;
};

describe(WhisperTeacherForcedDecoder, () => {
    it('loads both programs and reports their backends', async () => {
        const backend = new FakeBackend();
        const decoder = await loadDecoder(backend);

        expect(decoder.getEncoderBackends()).toBe('forward: xnnpack');
        expect(decoder.getStateBackends()).toBe('forward: xnnpack');
        decoder.dispose();
    });

    it('rejects a second load', async () => {
        const backend = new FakeBackend();
        const decoder = await loadDecoder(backend);

        await expect(decoder.load('/tmp/encode.pte', '/tmp/state.pte')).rejects.toThrow(ExecuTorchException);
        decoder.dispose();
    });

    it('rejects logits outputs that are not float32', async () => {
        const badState = new Map([
            ['fill_cross_kv', []],
            ['decode_step', [tensorParameter('int32', [1, 1, LOGITS_SIZE])]],
        ]);
        const decoder = createDecoder(new FakeBackend(badState));

        await expect(decoder.load('/tmp/encode.pte', '/tmp/state.pte')).rejects.toThrow('logits must be float32');
    });

    it('rejects a state program whose fill_cross_kv still returns kv_cross', async () => {
        const decoder = createDecoder(new FakeBackend(legacyStateSchemaWithKvOutput()));

        await expect(decoder.load('/tmp/encode.pte', '/tmp/state.pte')).rejects.toThrow('fill_cross_kv must return no tensor');
    });

    it('rejects a waveform whose length differs from the 30 s contract', async () => {
        const decoder = await loadDecoder(new FakeBackend());

        expect(() => decoder.decodeSegment('window_01', new Float32Array(1600), [], TimestampsMode.WithoutTimestamps)).toThrow(ExecuTorchException);
        decoder.dispose();
    });

    it('replays one segment: one encode and one cross-KV fill per segment, steps per token, all matched', async () => {
        const backend = new FakeBackend();
        backend.argmaxByStep = REFERENCE.slice(1);
        const decoder = await loadDecoder(backend);
        const waveform = new Float32Array(NB_WAVEFORM_SAMPLES);

        decoder.startMode();
        const segment = decoder.decodeSegment('window_01', waveform, [{ seek: 0, tokens: REFERENCE }], TimestampsMode.WithoutTimestamps);

        expect(segment.nbSegments).toBe(1);
        expect(segment.nbEncodes).toBe(1);
        expect(segment.nbCrossKvFills).toBe(1);
        expect(segment.nbDecodeSteps).toBe(REFERENCE.length - 1);
        expect(segment.nbTokensChecked).toBe(REFERENCE.length - 1);
        expect(segment.nbTokensMatched).toBe(REFERENCE.length - 1);
        expect(segment.encodeStats.nbSamples).toBe(1);
        expect(backend.seeks).toEqual([0]);
        expect(backend.nbFillCalls).toBe(1);
        expect(backend.stepCalls.tokens).toEqual(REFERENCE.slice(0, -1));
        expect(backend.stepCalls.positions).toEqual([0, 1, 2, 3, 4, 5]);
        decoder.dispose();
    });

    it('builds write/active masks exactly as the export contract requires', async () => {
        const backend = new FakeBackend();
        backend.argmaxByStep = REFERENCE.slice(1);
        const decoder = await loadDecoder(backend);

        decoder.startMode();
        decoder.decodeSegment('window_01', new Float32Array(NB_WAVEFORM_SAMPLES), [{ seek: 0, tokens: REFERENCE }], TimestampsMode.WithoutTimestamps);
        decoder.dispose();

        const position = 2;
        const writeMask = backend.stepCalls.writeMasks[position];
        const activeMask = backend.stepCalls.activeMasks[position];
        expect(writeMask[position]).toBe(1);
        expect(Array.from(writeMask).filter((value) => value === 1)).toHaveLength(1);
        expect(Array.from(activeMask).filter((value) => value === 1)).toHaveLength(position + 1);
        expect(activeMask[CACHE_LENGTH - 1]).toBe(0);
    });

    it('re-encodes at each recorded seek in timestamps mode', async () => {
        const backend = new FakeBackend();
        const secondSegment = [...TIMESTAMPS_PROMPT, 50415, 300, EOS_TOKEN];
        backend.argmaxByStep = [...REFERENCE.slice(1), ...secondSegment.slice(1)];
        const decoder = await loadDecoder(backend);

        decoder.startMode();
        const segment = decoder.decodeSegment('window_01', new Float32Array(NB_WAVEFORM_SAMPLES), [
            { seek: 0, tokens: REFERENCE },
            { seek: 1440, tokens: secondSegment },
        ], TimestampsMode.WithTimestamps);

        expect(backend.seeks).toEqual([0, 1440]);
        expect(segment.nbEncodes).toBe(2);
        expect(segment.nbCrossKvFills).toBe(2);
        expect(segment.nbDecodeSteps).toBe(REFERENCE.length - 1 + secondSegment.length - 1);
        // 10 of 11 predictions survive the HF processors; the only mismatch is
        // the first generated step of the first segment: in timestamps mode HF
        // forces it to be a timestamp, and REFERENCE is a notimestamps-shaped
        // sequence, so its first prediction (a text token) is masked by design
        expect(segment.nbTokensChecked).toBe(11);
        expect(segment.nbTokensMatched).toBe(10);
        decoder.dispose();
    });

    it('applies the suppress tokens before the argmax', async () => {
        const suppressedBackend = new FakeBackend();
        suppressedBackend.argmaxByStep = [...REFERENCE.slice(1)];
        const suppressedDecoder = await loadDecoder(suppressedBackend, [200]);
        const controlBackend = new FakeBackend();
        controlBackend.argmaxByStep = [...REFERENCE.slice(1)];
        const controlDecoder = await loadDecoder(controlBackend);

        suppressedDecoder.startMode();
        const suppressed = suppressedDecoder.decodeSegment('window_01', new Float32Array(NB_WAVEFORM_SAMPLES), [{ seek: 0, tokens: REFERENCE }], TimestampsMode.WithoutTimestamps);
        controlDecoder.startMode();
        const control = controlDecoder.decodeSegment('window_02', new Float32Array(NB_WAVEFORM_SAMPLES), [{ seek: 0, tokens: REFERENCE }], TimestampsMode.WithoutTimestamps);

        // the model's raw argmax is 200 (the reference token) but the HF
        // suppress_tokens masking runs BEFORE the argmax: the prediction falls
        // back to the first non-suppressed index and the step counts as a miss
        expect(suppressed.nbTokensChecked).toBe(REFERENCE.length - 1);
        expect(suppressed.nbTokensMatched).toBe(REFERENCE.length - 2);
        expect(control.nbTokensMatched).toBe(REFERENCE.length - 1);
        suppressedDecoder.dispose();
        controlDecoder.dispose();
    });

    it('counts argmax mismatches without breaking the run', async () => {
        const backend = new FakeBackend();
        backend.argmaxByStep = [101, 999, 103, 200, 201, EOS_TOKEN];
        const decoder = await loadDecoder(backend);

        decoder.startMode();
        const segment = decoder.decodeSegment('window_01', new Float32Array(NB_WAVEFORM_SAMPLES), [{ seek: 0, tokens: REFERENCE }], TimestampsMode.WithoutTimestamps);

        expect(segment.nbTokensChecked).toBe(6);
        expect(segment.nbTokensMatched).toBe(5);
        decoder.dispose();
    });

    it('disposes every transient tensor of a segment run', async () => {
        const backend = new FakeBackend();
        backend.argmaxByStep = REFERENCE.slice(1);
        const decoder = await loadDecoder(backend);

        decoder.startMode();
        decoder.decodeSegment('window_01', new Float32Array(NB_WAVEFORM_SAMPLES), [{ seek: 0, tokens: REFERENCE }], TimestampsMode.WithoutTimestamps);

        expect(backend.createdTensors.every((tensor) => tensor.isDisposed)).toBe(true);
        decoder.dispose();
    });

    it('disposes both programs on dispose', async () => {
        const backend = new FakeBackend();
        const decoder = await loadDecoder(backend);
        const disposeSpies = backend.loadedPrograms.map((program) => jest.spyOn(program, 'dispose'));
        decoder.dispose();

        expect(disposeSpies.every((spy) => spy.mock.calls.length === 1)).toBe(true);
        expect(decoder['encoderProgram']).toBeNull();
        expect(decoder['stateProgram']).toBeNull();
    });

    it('sums one mode into per-method timing stats and token agreement', async () => {
        const decoder = await loadDecoder(new FakeBackend());

        decoder.startMode();
        const segment = decoder.decodeSegment(
            'window_01',
            new Float32Array(NB_WAVEFORM_SAMPLES),
            [{ seek: 0, tokens: REFERENCE }],
            TimestampsMode.WithoutTimestamps,
        );
        const mode = decoder.finishMode(TimestampsMode.WithoutTimestamps, 30_000, [segment]);

        expect(mode.timestampsMode).toBe(TimestampsMode.WithoutTimestamps);
        expect(mode.audioDurationMs).toBe(30_000);
        expect(mode.wallMs).toBeGreaterThanOrEqual(0);
        expect(mode.encodeStats.nbSamples).toBe(1);
        expect(mode.crossKvFillStats.nbSamples).toBe(1);
        expect(mode.decodeStepStats.nbSamples).toBe(segment.nbDecodeSteps);
        expect(mode.nbTokensMatched).toBe(segment.nbTokensMatched);
        expect(mode.nbTokensChecked).toBe(segment.nbTokensChecked);
        decoder.dispose();
    });

    it('refuses to decode before load', () => {
        const decoder = createDecoder(new FakeBackend());

        expect(() =>
            decoder.decodeSegment(
                'window_01',
                new Float32Array(NB_WAVEFORM_SAMPLES),
                [{ seek: 0, tokens: REFERENCE }],
                TimestampsMode.WithoutTimestamps,
            ),
        ).toThrow(ExecuTorchException);
    });

    it('reports no backend metadata before load as an error', () => {
        const decoder = createDecoder(new FakeBackend());

        expect(() => decoder.getEncoderBackends()).toThrow('no loaded encoder program');
        expect(() => decoder.getStateBackends()).toThrow('no loaded state program');
    });
});
