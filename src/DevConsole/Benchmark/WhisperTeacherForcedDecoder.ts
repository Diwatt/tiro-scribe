import type { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException } from '@/Exception';
import type { NextTokenRules } from '@/InferenceModel/Asr';
import { NextTokenScores, TimestampsMode } from '@/InferenceModel/Asr';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import type { TeacherForcingSegment } from '../Value/TeacherForcingFixture';
import { TimingStats } from '../Value/TimingStats';
import { WhisperTeacherForcingModeResult } from '../Value/WhisperTeacherForcingModeResult';
import { WhisperTeacherForcingSegmentResult } from '../Value/WhisperTeacherForcingSegmentResult';

/**
 * Times the stateful Whisper turbo .pte pair (encode, fill_cross_kv, decode_step) by replaying reference token
 * streams instead of the decoded ones: the call count matches a free decode, and every predicted token is compared
 * to the reference. Runs synchronously on the JS thread, so the screen freezes during a mode.
 */
export class WhisperTeacherForcedDecoder {
    public static readonly ENCODE_METHOD = 'forward';
    public static readonly FILL_CROSS_KV_METHOD = 'fill_cross_kv';
    public static readonly DECODE_STEP_METHOD = 'decode_step';
    public static readonly NB_WAVEFORM_SAMPLES = 480_000; // 30 s @ 16 kHz
    public static readonly SEEK_SHAPE: readonly number[] = [1];
    public static readonly TOKEN_SHAPE: readonly number[] = [1, 1];
    public static readonly PROMPT_LENGTH_WITHOUT_TIMESTAMPS = 4;
    public static readonly PROMPT_LENGTH_WITH_TIMESTAMPS = 3;
    private static readonly WRITE_MASK_INPUT_INDEX = 2;

    private cacheLength: number | null = null;
    private crossKvFillDurationsMs: number[] = [];
    private decodeStepDurationsMs: number[] = [];
    private encodeDurationsMs: number[] = [];
    private encoderProgram: ExecuTorchProgram | null = null;
    private encodingsDtype: ExecuTorchDType | null = null;
    private encodingsShape: readonly number[] | null = null;
    private lastEncodings: Float32Array | null = null;
    private modeStartedAtMs = 0;
    private scoresShape: readonly number[] | null = null;
    private stateProgram: ExecuTorchProgram | null = null;

    public constructor(
        private readonly backend: ExecuTorchBackend,
        private readonly logger: AppLogger,
        private readonly tokenRules: NextTokenRules,
    ) {}

    /** Loads both programs, reads their method signatures and returns the load time (ms). */
    public async load(encoderPath: string, statePath: string): Promise<number> {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperTeacherForcedDecoder already holds loaded programs');
        }

        const startedAtMs = performance.now();
        this.encoderProgram = await this.backend.loadProgram(encoderPath);
        this.stateProgram = await this.backend.loadProgram(statePath);
        const loadMs = performance.now() - startedAtMs;
        this.readMethodSignatures();

        return loadMs;
    }

    public getEncoderBackends(): string {
        return this.formatBackends(this.requireEncoderProgram().backends);
    }

    public getStateBackends(): string {
        return this.formatBackends(this.requireStateProgram().backends);
    }

    public startMode(): void {
        this.modeStartedAtMs = performance.now();
        this.encodeDurationsMs = [];
        this.crossKvFillDurationsMs = [];
        this.decodeStepDurationsMs = [];
    }

    public decodeSegment(
        segmentName: string,
        waveform: Float32Array,
        segments: readonly TeacherForcingSegment[],
        mode: TimestampsMode,
    ): WhisperTeacherForcingSegmentResult {
        if (waveform.length !== WhisperTeacherForcedDecoder.NB_WAVEFORM_SAMPLES) {
            throw new ExecuTorchException(
                `Segment '${segmentName}' has ${waveform.length} samples, expected ${WhisperTeacherForcedDecoder.NB_WAVEFORM_SAMPLES}`,
            );
        }

        const promptLength =
            mode === TimestampsMode.WithoutTimestamps
                ? WhisperTeacherForcedDecoder.PROMPT_LENGTH_WITHOUT_TIMESTAMPS
                : WhisperTeacherForcedDecoder.PROMPT_LENGTH_WITH_TIMESTAMPS;
        let nbDecodeSteps = 0;
        let nbTokensMatched = 0;
        const segmentEncodeDurationsMs: number[] = [];
        const waveformTensor = this.backend.createTensor(
            'float32',
            [WhisperTeacherForcedDecoder.NB_WAVEFORM_SAMPLES],
            waveform,
        );

        try {
            for (const segment of segments) {
                segmentEncodeDurationsMs.push(this.encode(segment.seek, waveformTensor));
                this.fillCrossKv();

                const tokens = segment.tokens;
                for (let position = 0; position + 1 < tokens.length; position++) {
                    // Generated tokens include tokens[position], as in the HF reference decode.
                    const predicted = this.decodeStep(
                        tokens[position],
                        position,
                        mode,
                        tokens.slice(promptLength, position + 1),
                        position + 1 === promptLength,
                    );
                    nbDecodeSteps++;
                    if (predicted === tokens[position + 1]) {
                        nbTokensMatched++;
                    }
                }
            }
        } finally {
            waveformTensor.dispose();
        }

        return new WhisperTeacherForcingSegmentResult(
            segmentName,
            segments.length,
            segments.length,
            segments.length,
            nbDecodeSteps,
            nbTokensMatched,
            nbDecodeSteps,
            TimingStats.fromDurations(segmentEncodeDurationsMs),
        );
    }

    public finishMode(
        mode: TimestampsMode,
        audioDurationMs: number,
        segments: readonly WhisperTeacherForcingSegmentResult[],
    ): WhisperTeacherForcingModeResult {
        const result = WhisperTeacherForcingModeResult.create(
            mode,
            audioDurationMs,
            performance.now() - this.modeStartedAtMs,
            TimingStats.fromDurations(this.encodeDurationsMs),
            TimingStats.fromDurations(this.crossKvFillDurationsMs),
            TimingStats.fromDurations(this.decodeStepDurationsMs),
            segments,
        );
        this.logger.debug('[WhisperTeacherForcedDecoder] mode done', {
            mode,
            realTimeFactor: result.realTimeFactor,
            encodeMedianMs: result.encodeStats.medianMs,
            crossKvFillMedianMs: result.crossKvFillStats.medianMs,
            decodeStepMedianMs: result.decodeStepStats.medianMs,
        });

        return result;
    }

    public dispose(): void {
        this.encoderProgram?.dispose();
        this.stateProgram?.dispose();
        this.encoderProgram = null;
        this.stateProgram = null;
        this.lastEncodings = null;
    }

    /** Runs the encoder at the given mel seek and returns its duration (ms). */
    private encode(seek: number, waveformTensor: ExecuTorchTensor): number {
        const seekTensor = this.backend.createTensor(
            'int64',
            WhisperTeacherForcedDecoder.SEEK_SHAPE,
            new BigInt64Array([BigInt(seek)]),
        );
        const encodingsTensor = this.backend.createTensor(this.requireEncodingsDtype(), this.requireEncodingsShape());

        const startedAtMs = performance.now();
        this.requireEncoderProgram().execute(
            WhisperTeacherForcedDecoder.ENCODE_METHOD,
            [waveformTensor, seekTensor],
            [encodingsTensor],
        );
        const durationMs = performance.now() - startedAtMs;
        this.encodeDurationsMs.push(durationMs);

        this.lastEncodings = this.readFloat32Output(encodingsTensor, WhisperTeacherForcedDecoder.ENCODE_METHOD);
        seekTensor.dispose();
        encodingsTensor.dispose();

        return durationMs;
    }

    private fillCrossKv(): void {
        const encodings = this.lastEncodings;
        if (encodings == null) {
            throw new ExecuTorchException('fill_cross_kv called before an encode produced encodings');
        }
        const encodingsTensor = this.backend.createTensor(
            this.requireEncodingsDtype(),
            this.requireEncodingsShape(),
            encodings,
        );

        const startedAtMs = performance.now();
        // No output tensor: RNE would copy any declared output (~196 MB per segment) back to JS.
        this.requireStateProgram().execute(WhisperTeacherForcedDecoder.FILL_CROSS_KV_METHOD, [encodingsTensor], []);
        this.crossKvFillDurationsMs.push(performance.now() - startedAtMs);

        encodingsTensor.dispose();
    }

    /** Runs one decoder step and returns the token the production rules would pick. */
    private decodeStep(
        token: number,
        position: number,
        mode: TimestampsMode,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
    ): number {
        const cacheLength = this.requireCacheLength();
        const writeMask = new Float32Array(cacheLength);
        writeMask[position] = 1;
        const activeMask = new Float32Array(cacheLength);
        activeMask.fill(1, 0, position + 1);
        const tokenTensor = this.backend.createTensor(
            'int64',
            WhisperTeacherForcedDecoder.TOKEN_SHAPE,
            new BigInt64Array([BigInt(token)]),
        );
        const positionTensor = this.backend.createTensor(
            'int64',
            WhisperTeacherForcedDecoder.TOKEN_SHAPE,
            new BigInt64Array([BigInt(position)]),
        );
        const writeMaskTensor = this.backend.createTensor('float32', [cacheLength], writeMask);
        const activeMaskTensor = this.backend.createTensor('float32', [cacheLength], activeMask);
        const scoresTensor = this.backend.createTensor('float32', this.requireScoresShape());

        const startedAtMs = performance.now();
        this.requireStateProgram().execute(
            WhisperTeacherForcedDecoder.DECODE_STEP_METHOD,
            [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor],
            [scoresTensor],
        );
        this.decodeStepDurationsMs.push(performance.now() - startedAtMs);

        const scores = new NextTokenScores(
            this.readFloat32Output(scoresTensor, WhisperTeacherForcedDecoder.DECODE_STEP_METHOD),
        );
        tokenTensor.dispose();
        positionTensor.dispose();
        writeMaskTensor.dispose();
        activeMaskTensor.dispose();
        scoresTensor.dispose();

        // The reference applied the token rules before the argmax: compare like with like.
        return this.tokenRules.decideNextToken(scores, generatedTokens, isFirstGeneratedStep, mode).token;
    }

    /** Caches the tensor shapes and dtypes the three methods declare, and checks their contracts. */
    private readMethodSignatures(): void {
        const encoder = this.requireEncoderProgram();
        const encodingsOutput = this.getTensorOutput(encoder.outputSchema, WhisperTeacherForcedDecoder.ENCODE_METHOD, encoder.path);
        this.encodingsDtype = encodingsOutput.getDtype();
        this.encodingsShape = this.getConstantShape(encodingsOutput, WhisperTeacherForcedDecoder.ENCODE_METHOD, encoder.path);

        const state = this.requireStateProgram();
        const fillOutputs = state.outputSchema.get(WhisperTeacherForcedDecoder.FILL_CROSS_KV_METHOD);
        if (fillOutputs == null) {
            throw new ExecuTorchException(
                `State program '${state.path}' declares no method '${WhisperTeacherForcedDecoder.FILL_CROSS_KV_METHOD}'`,
            );
        }
        if (fillOutputs.some((parameter) => parameter.isTensor())) {
            throw new ExecuTorchException(
                `State program '${state.path}': fill_cross_kv must return no tensor (RNE copies every declared ` +
                    `output to JS) — re-export with a returnless fill_cross_kv`,
            );
        }

        const stepInputs = this.getMethodInputs(state.inputSchema, WhisperTeacherForcedDecoder.DECODE_STEP_METHOD, state.path);
        const writeMaskInput = stepInputs[WhisperTeacherForcedDecoder.WRITE_MASK_INPUT_INDEX];
        if (writeMaskInput == null || !writeMaskInput.isTensor()) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperTeacherForcedDecoder.DECODE_STEP_METHOD}' input ` +
                    `${WhisperTeacherForcedDecoder.WRITE_MASK_INPUT_INDEX} must be the write_mask tensor`,
            );
        }
        this.cacheLength = this.getConstantShape(
            writeMaskInput,
            `${WhisperTeacherForcedDecoder.DECODE_STEP_METHOD} write_mask`,
            state.path,
        )[0];

        const scoresOutput = this.getTensorOutput(state.outputSchema, WhisperTeacherForcedDecoder.DECODE_STEP_METHOD, state.path);
        if (scoresOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': logits must be float32 (got '${scoresOutput.getDtype()}')`,
            );
        }
        this.scoresShape = this.getConstantShape(scoresOutput, WhisperTeacherForcedDecoder.DECODE_STEP_METHOD, state.path);
    }

    private getMethodInputs(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        methodName: string,
        programPath: string,
    ): readonly ExecuTorchParameter[] {
        const inputs = schema.get(methodName);
        if (inputs == null) {
            throw new ExecuTorchException(`Program '${programPath}' declares no method '${methodName}'`);
        }

        return inputs;
    }

    /** The first output of the method, which must be a tensor. */
    private getTensorOutput(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        methodName: string,
        programPath: string,
    ): ExecuTorchParameter {
        const output = schema.get(methodName)?.[0];
        if (output == null || !output.isTensor()) {
            throw new ExecuTorchException(`Program '${programPath}': ${methodName} output 0 is not a tensor`);
        }

        return output;
    }

    private getConstantShape(parameter: ExecuTorchParameter, label: string, programPath: string): readonly number[] {
        return parameter.getShape().map((dimension) => {
            if (!dimension.isConstant()) {
                throw new ExecuTorchException(`Program '${programPath}': ${label} declares a non-constant dimension`);
            }

            return dimension.getConstantValue();
        });
    }

    private readFloat32Output(tensor: ExecuTorchTensor, methodName: string): Float32Array {
        const nbElements = tensor.shape.reduce((product, size) => product * size, 1);
        const values = tensor.getData(new Float32Array(nbElements));
        if (!(values instanceof Float32Array)) {
            throw new ExecuTorchException(`ExecuTorch method '${methodName}' returned a non-float32 output`);
        }

        return values;
    }

    private requireEncoderProgram(): ExecuTorchProgram {
        if (this.encoderProgram == null) {
            throw new ExecuTorchException('WhisperTeacherForcedDecoder has no loaded encoder program');
        }

        return this.encoderProgram;
    }

    private requireStateProgram(): ExecuTorchProgram {
        if (this.stateProgram == null) {
            throw new ExecuTorchException('WhisperTeacherForcedDecoder has no loaded state program');
        }

        return this.stateProgram;
    }

    private requireCacheLength(): number {
        return WhisperTeacherForcedDecoder.requireLoaded(this.cacheLength);
    }

    private requireEncodingsDtype(): ExecuTorchDType {
        return WhisperTeacherForcedDecoder.requireLoaded(this.encodingsDtype);
    }

    private requireEncodingsShape(): readonly number[] {
        return WhisperTeacherForcedDecoder.requireLoaded(this.encodingsShape);
    }

    private requireScoresShape(): readonly number[] {
        return WhisperTeacherForcedDecoder.requireLoaded(this.scoresShape);
    }

    private formatBackends(backends: ReadonlyMap<string, readonly string[]>): string {
        const formatted = [...backends.entries()]
            .map(([methodName, names]) => `${methodName}: ${names.join('+')}`)
            .join(', ');

        return formatted.length > 0 ? formatted : 'no backend metadata';
    }

    private static requireLoaded<TValue>(value: TValue | null): TValue {
        if (value == null) {
            throw new ExecuTorchException('WhisperTeacherForcedDecoder is not loaded: call load() first');
        }

        return value;
    }
}
