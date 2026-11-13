import type { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException } from '@/Exception';
import { WhisperLogitProcessors } from '@/InferenceModel/Asr';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import type { TeacherForcingSegment } from '../Data/TeacherForcingFixture';
import { TimingStats } from '../Data/TimingStats';
import { WhisperTurboModeResult } from '../Data/WhisperTurboModeResult';
import { WhisperTurboWindowResult } from '../Data/WhisperTurboWindowResult';

/**
 * WhisperTurboRunner – Device bench over the stateful turbo .pte pair
 * (encode + fill_cross_kv + teacher-forced decode_step), executed through the
 * app's react-native-executorch backend. Replays the reference token streams
 * recorded by fixtures-local/gen_device_teacher_forcing.py so the number of
 * encode/fill/step calls matches a free decoding run, while every argmax is
 * checked against the reference token for a cross-device sanity signal.
 *
 * The whole run is synchronous on the JS thread (current app conditions, TODO
 * P6 worklet dispatch pending): the screen freezes for the duration of a mode.
 */
export class WhisperTurboRunner {
    public static readonly ENCODER_METHOD = 'forward';
    public static readonly FILL_METHOD = 'fill_cross_kv';
    public static readonly STEP_METHOD = 'decode_step';
    public static readonly WAVEFORM_SAMPLES = 480_000; // 30 s @ 16 kHz
    public static readonly SEEK_SHAPE: readonly number[] = [1];
    public static readonly TOKEN_SHAPE: readonly number[] = [1, 1];
    public static readonly EOS_TOKEN = 50257;
    public static readonly PROMPT_NO_TIMESTAMPS_LENGTH = 4;
    public static readonly PROMPT_TIMESTAMPS_LENGTH = 3;

    private encoderProgram: ExecuTorchProgram | null = null;
    private stateProgram: ExecuTorchProgram | null = null;
    private pendingEncodings: Float32Array | null = null;
    private modeStartedAtMs = 0;
    private encodeDurationsMs: number[] = [];
    private fillDurationsMs: number[] = [];
    private stepDurationsMs: number[] = [];
    private encodingsDtype: ExecuTorchDType | null = null;
    private encodingsShape: readonly number[] | null = null;
    private cacheLength: number | null = null;
    private logitsShape: readonly number[] | null = null;

    public constructor(
        private readonly backend: ExecuTorchBackend,
        private readonly logger: AppLogger,
    ) {}

    public async load(encoderPath: string, statePath: string): Promise<number> {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperTurboRunner already holds loaded programs');
        }

        const startedAtMs = performance.now();
        this.encoderProgram = await this.backend.loadProgram(encoderPath);
        this.stateProgram = await this.backend.loadProgram(statePath);
        const loadMs = performance.now() - startedAtMs;
        this.describeMethods();

        return loadMs;
    }

    public encoderBackends(): string {
        return this.formatBackends(this.requireEncoder().backends);
    }

    public stateBackends(): string {
        return this.formatBackends(this.requireState().backends);
    }

    public beginMode(): void {
        this.modeStartedAtMs = performance.now();
        this.encodeDurationsMs = [];
        this.fillDurationsMs = [];
        this.stepDurationsMs = [];
    }

    public runWindow(
        windowName: string,
        waveform: Float32Array,
        segments: readonly TeacherForcingSegment[],
        mode: 'notimestamps' | 'timestamps',
        suppressTokens: readonly number[],
    ): WhisperTurboWindowResult {
        if (waveform.length !== WhisperTurboRunner.WAVEFORM_SAMPLES) {
            throw new ExecuTorchException(
                `Window '${windowName}' has ${waveform.length} samples, expected ${WhisperTurboRunner.WAVEFORM_SAMPLES}`,
            );
        }

        const promptLength =
            mode === 'notimestamps'
                ? WhisperTurboRunner.PROMPT_NO_TIMESTAMPS_LENGTH
                : WhisperTurboRunner.PROMPT_TIMESTAMPS_LENGTH;
        let nbEncode = 0;
        let nbFillCrossKv = 0;
        let nbDecodeSteps = 0;
        let nbTokensMatched = 0;
        let nbTokensChecked = 0;
        const encodeDurationsMs: number[] = [];
        const waveformTensor = this.backend.createTensor('float32', [WhisperTurboRunner.WAVEFORM_SAMPLES], waveform);

        try {
            for (const segment of segments) {
                this.runEncode(segment.seek, waveformTensor, encodeDurationsMs);
                nbEncode++;
                this.runFillCrossKv();
                nbFillCrossKv++;

                const tokens = segment.tokens;
                for (let position = 0; position + 1 < tokens.length; position++) {
                    // parity with whisper_decode.py / HF: at the step consuming
                    // tokens[position], `generated` holds every token produced so
                    // far INCLUDING tokens[position] (generated by the previous
                    // step) — an exclusive slice drops it and the ts rules
                    // misjudge the last-was-timestamp state
                    const predicted = this.runDecodeStep(
                        tokens[position],
                        position,
                        mode,
                        suppressTokens,
                        tokens.slice(promptLength, position + 1),
                        position + 1 === promptLength,
                    );
                    nbDecodeSteps++;
                    nbTokensChecked++;
                    if (predicted === tokens[position + 1]) {
                        nbTokensMatched++;
                    }
                }
            }
        } finally {
            waveformTensor.dispose();
        }

        return WhisperTurboWindowResult.create(
            windowName,
            segments.length,
            nbEncode,
            nbFillCrossKv,
            nbDecodeSteps,
            nbTokensMatched,
            nbTokensChecked,
            TimingStats.create(encodeDurationsMs),
        );
    }

    public endMode(
        mode: string,
        audioDurationMs: number,
        windows: readonly WhisperTurboWindowResult[],
    ): WhisperTurboModeResult {
        const totalDurationMs = performance.now() - this.modeStartedAtMs;
        const nbTokensMatched = windows.reduce((sum, window) => sum + window.nbTokensMatched, 0);
        const nbTokensChecked = windows.reduce((sum, window) => sum + window.nbTokensChecked, 0);
        const result = WhisperTurboModeResult.create(
            mode,
            audioDurationMs,
            totalDurationMs,
            TimingStats.create(this.encodeDurationsMs),
            TimingStats.create(this.fillDurationsMs),
            TimingStats.create(this.stepDurationsMs),
            nbTokensMatched,
            nbTokensChecked,
            windows,
        );
        this.logger.debug('[WhisperTurboRunner] mode done', {
            mode,
            rtf: result.rtf,
            encodeMedianMs: result.encodeStats.medianMs,
            fillMedianMs: result.fillCrossKvStats.medianMs,
            stepMedianMs: result.decodeStepStats.medianMs,
        });

        return result;
    }

    public dispose(): void {
        this.encoderProgram?.dispose();
        this.stateProgram?.dispose();
        this.encoderProgram = null;
        this.stateProgram = null;
        this.pendingEncodings = null;
    }

    private runEncode(seek: number, waveformTensor: ExecuTorchTensor, encodeDurationsMs: number[]): void {
        const seekTensor = this.backend.createTensor(
            'int64',
            WhisperTurboRunner.SEEK_SHAPE,
            new BigInt64Array([BigInt(seek)]),
        );
        const encodingsTensor = this.backend.createTensor(
            this.requireLoaded(this.encodingsDtype),
            this.requireLoadedShape(this.encodingsShape),
        );

        const startedAtMs = performance.now();
        this.requireEncoder().execute(
            WhisperTurboRunner.ENCODER_METHOD,
            [waveformTensor, seekTensor],
            [encodingsTensor],
        );
        const durationMs = performance.now() - startedAtMs;
        encodeDurationsMs.push(durationMs);
        this.encodeDurationsMs.push(durationMs);

        this.pendingEncodings = this.readFloat32(encodingsTensor, WhisperTurboRunner.ENCODER_METHOD);
        seekTensor.dispose();
        encodingsTensor.dispose();
    }

    private runFillCrossKv(): void {
        const encodings = this.pendingEncodings;
        if (encodings == null) {
            throw new ExecuTorchException('fill_cross_kv called before an encode produced encodings');
        }
        const inputTensor = this.backend.createTensor(
            this.requireLoaded(this.encodingsDtype),
            this.requireLoadedShape(this.encodingsShape),
            encodings,
        );

        const startedAtMs = performance.now();
        // no output placeholder: fill_cross_kv writes the in-program kv_cross
        // buffer and returns nothing (no-copy contract) — RNE would memcpy any
        // declared output (~196 MB per window) into JS for nothing
        this.requireState().execute(WhisperTurboRunner.FILL_METHOD, [inputTensor], []);
        this.fillDurationsMs.push(performance.now() - startedAtMs);

        inputTensor.dispose();
    }

    private runDecodeStep(
        token: number,
        position: number,
        mode: 'notimestamps' | 'timestamps',
        suppressTokens: readonly number[],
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
            WhisperTurboRunner.TOKEN_SHAPE,
            new BigInt64Array([BigInt(token)]),
        );
        const positionTensor = this.backend.createTensor(
            'int64',
            WhisperTurboRunner.TOKEN_SHAPE,
            new BigInt64Array([BigInt(position)]),
        );
        const writeMaskTensor = this.backend.createTensor('float32', [cacheLength], writeMask);
        const activeMaskTensor = this.backend.createTensor('float32', [cacheLength], activeMask);
        const logitsTensor = this.backend.createTensor('float32', this.requireLoadedShape(this.logitsShape));

        const startedAtMs = performance.now();
        this.requireState().execute(
            WhisperTurboRunner.STEP_METHOD,
            [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor],
            [logitsTensor],
        );
        this.stepDurationsMs.push(performance.now() - startedAtMs);

        const logits = this.readFloat32(logitsTensor, WhisperTurboRunner.STEP_METHOD);
        tokenTensor.dispose();
        positionTensor.dispose();
        writeMaskTensor.dispose();
        activeMaskTensor.dispose();
        logitsTensor.dispose();

        // the reference sequences were generated with the HF logit processors
        // applied BEFORE the argmax: compare like against like
        WhisperLogitProcessors.apply(logits, generatedTokens, isFirstGeneratedStep, mode, suppressTokens);

        return WhisperTurboRunner.argmax(logits);
    }

    private describeMethods(): void {
        const encoder = this.requireEncoder();
        const encodingsOutput = this.tensorOutput(
            encoder.outputSchema,
            WhisperTurboRunner.ENCODER_METHOD,
            0,
            encoder.path,
        );
        this.encodingsDtype = encodingsOutput.getDtype();
        this.encodingsShape = this.constantShape(encodingsOutput, WhisperTurboRunner.ENCODER_METHOD, encoder.path);

        const state = this.requireState();
        const fillOutputs = state.outputSchema.get(WhisperTurboRunner.FILL_METHOD);
        if (fillOutputs == null) {
            throw new ExecuTorchException(
                `State program '${state.path}' declares no method '${WhisperTurboRunner.FILL_METHOD}'`,
            );
        }
        if (fillOutputs.some((parameter) => parameter.isTensor())) {
            throw new ExecuTorchException(
                `State program '${state.path}': fill_cross_kv must return no tensor (no-copy contract, RNE would ` +
                    `memcpy every declared output to JS) — re-export with a returnless fill_cross_kv`,
            );
        }

        const stepInputs = this.tensorInputs(state.inputSchema, WhisperTurboRunner.STEP_METHOD, state.path);
        if (stepInputs.length < 3 || !stepInputs[2].isTensor()) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperTurboRunner.STEP_METHOD}' input 2 must be the write_mask tensor`,
            );
        }
        this.cacheLength = this.constantShape(
            stepInputs[2],
            `${WhisperTurboRunner.STEP_METHOD} input 2`,
            state.path,
        )[0];

        const logitsOutput = this.tensorOutput(state.outputSchema, WhisperTurboRunner.STEP_METHOD, 0, state.path);
        if (logitsOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': logits must be float32 (got '${logitsOutput.getDtype()}')`,
            );
        }
        this.logitsShape = this.constantShape(logitsOutput, WhisperTurboRunner.STEP_METHOD, state.path);
    }

    private tensorInputs(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        methodName: string,
        path: string,
    ): readonly ExecuTorchParameter[] {
        const inputs = schema.get(methodName);
        if (inputs == null) {
            throw new ExecuTorchException(`Program '${path}' declares no method '${methodName}'`);
        }

        return inputs;
    }

    private tensorOutput(
        schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        methodName: string,
        index: number,
        path: string,
    ): ExecuTorchParameter {
        return this.tensorParameter(schema.get(methodName)?.[index], `${methodName} output ${index}`, path);
    }

    private tensorParameter(
        parameter: ExecuTorchParameter | undefined,
        label: string,
        path: string,
    ): ExecuTorchParameter {
        if (parameter == null || !parameter.isTensor()) {
            throw new ExecuTorchException(`Program '${path}': ${label} is not a tensor`);
        }

        return parameter;
    }

    private constantShape(parameter: ExecuTorchParameter, label: string, path: string): readonly number[] {
        return parameter.getShape().map((dimension) => {
            if (!dimension.isConstant()) {
                throw new ExecuTorchException(`Program '${path}': ${label} declares a non-constant dimension`);
            }

            return dimension.getConstantValue();
        });
    }

    private readFloat32(tensor: ExecuTorchTensor, methodName: string): Float32Array {
        const elements = tensor.shape.reduce((product, size) => product * size, 1);
        const destination = new Float32Array(elements);
        const result = tensor.getData(destination);
        if (!(result instanceof Float32Array)) {
            throw new ExecuTorchException(`ExecuTorch method '${methodName}' returned a non-float32 output`);
        }

        return result;
    }

    private requireEncoder(): ExecuTorchProgram {
        if (this.encoderProgram == null) {
            throw new ExecuTorchException('WhisperTurboRunner has no loaded encoder program');
        }

        return this.encoderProgram;
    }

    private requireState(): ExecuTorchProgram {
        if (this.stateProgram == null) {
            throw new ExecuTorchException('WhisperTurboRunner has no loaded state program');
        }

        return this.stateProgram;
    }

    private requireCacheLength(): number {
        if (this.cacheLength == null) {
            throw new ExecuTorchException('WhisperTurboRunner is not loaded: call load() first');
        }

        return this.cacheLength;
    }

    private requireLoaded(dtype: ExecuTorchDType | null): ExecuTorchDType {
        if (dtype == null) {
            throw new ExecuTorchException('WhisperTurboRunner is not loaded: call load() first');
        }

        return dtype;
    }

    private requireLoadedShape(shape: readonly number[] | null): readonly number[] {
        if (shape == null) {
            throw new ExecuTorchException('WhisperTurboRunner is not loaded: call load() first');
        }

        return shape;
    }

    private formatBackends(backends: ReadonlyMap<string, readonly string[]>): string {
        const formatted = [...backends.entries()]
            .map(([methodName, names]) => `${methodName}: ${names.join('+')}`)
            .join(', ');

        return formatted.length > 0 ? formatted : 'no backend metadata';
    }

    private static argmax(values: Float32Array): number {
        let best = 0;
        for (let index = 1; index < values.length; index++) {
            if (values[index] > values[best]) {
                best = index;
            }
        }

        return best;
    }
}
