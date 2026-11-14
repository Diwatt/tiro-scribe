import { ExecuTorchException } from '@/Exception';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';

/**
 * WhisperTurboPrograms – Production driver over the stateful turbo .pte pair:
 * loads the encoder program and the decode-state program through the
 * react-native-executorch backend, and exposes the three machine operations of
 * a Whisper decoding run — encode the 30 s window, write the encodings into
 * the in-program cross-attention cache, and one decode_step returning raw
 * next-token logits. The kv cache stays inside the program between calls: a
 * run is strictly encode → fill_cross_kv → steps. The decoding policy (logit
 * processors, argmax, loop guard) lives in WhisperFreeDecoder.
 */
export class WhisperTurboPrograms {
    private static readonly ENCODER_METHOD = 'forward';
    private static readonly FILL_METHOD = 'fill_cross_kv';
    private static readonly STEP_METHOD = 'decode_step';
    /** The frozen turbo input: 30 s of float samples at 16 kHz. */
    public static readonly WAVEFORM_SAMPLES = 480_000;
    private static readonly SEEK_SHAPE: readonly number[] = [1];
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];

    private encoderProgram: ExecuTorchProgram | null = null;
    private stateProgram: ExecuTorchProgram | null = null;
    private encodingsDtype: ExecuTorchDType | null = null;
    private encodingsShape: readonly number[] | null = null;
    private cacheLength: number | null = null;
    private logitsShape: readonly number[] | null = null;

    public constructor(private readonly backend: ExecuTorchBackend) {}

    public async load(encoderPath: string, statePath: string): Promise<void> {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperTurboPrograms already holds loaded programs');
        }

        this.encoderProgram = await this.backend.loadProgram(encoderPath);
        this.stateProgram = await this.backend.loadProgram(statePath);
        this.describeMethods();
    }

    /** Encodes the full window (float samples within [-1, 1]) and returns the encodings. */
    public encode(waveform: Float32Array): Float32Array {
        if (waveform.length !== WhisperTurboPrograms.WAVEFORM_SAMPLES) {
            throw new ExecuTorchException(
                `Whisper turbo encode expects ${WhisperTurboPrograms.WAVEFORM_SAMPLES} samples, got ${waveform.length}`,
            );
        }

        const waveformTensor = this.backend.createTensor('float32', [WhisperTurboPrograms.WAVEFORM_SAMPLES], waveform);
        const seekTensor = this.backend.createTensor(
            'int64',
            WhisperTurboPrograms.SEEK_SHAPE,
            new BigInt64Array([0n]),
        );
        const encodingsTensor = this.backend.createTensor(
            this.requireLoaded(this.encodingsDtype),
            this.requireLoadedShape(this.encodingsShape),
        );

        try {
            this.requireEncoder().execute(
                WhisperTurboPrograms.ENCODER_METHOD,
                [waveformTensor, seekTensor],
                [encodingsTensor],
            );

            return this.readFloat32(encodingsTensor, WhisperTurboPrograms.ENCODER_METHOD);
        } finally {
            waveformTensor.dispose();
            seekTensor.dispose();
            encodingsTensor.dispose();
        }
    }

    /** Writes the encodings into the in-program kv_cross buffer. Returns
     * nothing: the no-copy contract — RNE would memcpy any declared output
     * (~196 MB per window) into JS for nothing. */
    public fillCrossKv(encodings: Float32Array): void {
        const inputTensor = this.backend.createTensor(
            this.requireLoaded(this.encodingsDtype),
            this.requireLoadedShape(this.encodingsShape),
            encodings,
        );

        try {
            this.requireState().execute(WhisperTurboPrograms.FILL_METHOD, [inputTensor], []);
        } finally {
            inputTensor.dispose();
        }
    }

    /** One decode step: consumes the token at the given position and returns
     * the raw next-token logits — the decoding policy applies before any argmax. */
    public decodeStep(token: number, position: number): Float32Array {
        const cacheLength = this.requireCacheLength();
        if (position >= cacheLength) {
            throw new ExecuTorchException(
                `decode_step position ${position} exceeds the program cache length ${cacheLength}`,
            );
        }

        const writeMask = new Float32Array(cacheLength);
        writeMask[position] = 1;
        const activeMask = new Float32Array(cacheLength);
        activeMask.fill(1, 0, position + 1);
        const tokenTensor = this.backend.createTensor(
            'int64',
            WhisperTurboPrograms.TOKEN_SHAPE,
            new BigInt64Array([BigInt(token)]),
        );
        const positionTensor = this.backend.createTensor(
            'int64',
            WhisperTurboPrograms.TOKEN_SHAPE,
            new BigInt64Array([BigInt(position)]),
        );
        const writeMaskTensor = this.backend.createTensor('float32', [cacheLength], writeMask);
        const activeMaskTensor = this.backend.createTensor('float32', [cacheLength], activeMask);
        const logitsTensor = this.backend.createTensor('float32', this.requireLoadedShape(this.logitsShape));

        try {
            this.requireState().execute(
                WhisperTurboPrograms.STEP_METHOD,
                [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor],
                [logitsTensor],
            );

            return this.readFloat32(logitsTensor, WhisperTurboPrograms.STEP_METHOD);
        } finally {
            tokenTensor.dispose();
            positionTensor.dispose();
            writeMaskTensor.dispose();
            activeMaskTensor.dispose();
            logitsTensor.dispose();
        }
    }

    public getCacheLength(): number {
        return this.requireCacheLength();
    }

    public dispose(): void {
        this.encoderProgram?.dispose();
        this.stateProgram?.dispose();
        this.encoderProgram = null;
        this.stateProgram = null;
    }

    private describeMethods(): void {
        const encoder = this.requireEncoder();
        this.encodingsDtype = this.tensorOutput(encoder.outputSchema, WhisperTurboPrograms.ENCODER_METHOD, 0, encoder.path).getDtype();
        this.encodingsShape = this.constantShape(
            this.tensorOutput(encoder.outputSchema, WhisperTurboPrograms.ENCODER_METHOD, 0, encoder.path),
            WhisperTurboPrograms.ENCODER_METHOD,
            encoder.path,
        );

        const state = this.requireState();
        const fillOutputs = state.outputSchema.get(WhisperTurboPrograms.FILL_METHOD);
        if (fillOutputs == null) {
            throw new ExecuTorchException(
                `State program '${state.path}' declares no method '${WhisperTurboPrograms.FILL_METHOD}'`,
            );
        }
        if (fillOutputs.some((parameter) => parameter.isTensor())) {
            throw new ExecuTorchException(
                `State program '${state.path}': fill_cross_kv must return no tensor (no-copy contract, RNE would ` +
                    `memcpy every declared output to JS) — re-export with a returnless fill_cross_kv`,
            );
        }

        const stepInputs = this.tensorInputs(state.inputSchema, WhisperTurboPrograms.STEP_METHOD, state.path);
        if (stepInputs.length < 3 || !stepInputs[2].isTensor()) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperTurboPrograms.STEP_METHOD}' input 2 must be the write_mask tensor`,
            );
        }
        this.cacheLength = this.constantShape(
            stepInputs[2],
            `${WhisperTurboPrograms.STEP_METHOD} input 2`,
            state.path,
        )[0];

        const logitsOutput = this.tensorOutput(state.outputSchema, WhisperTurboPrograms.STEP_METHOD, 0, state.path);
        if (logitsOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': logits must be float32 (got '${logitsOutput.getDtype()}')`,
            );
        }
        this.logitsShape = this.constantShape(logitsOutput, WhisperTurboPrograms.STEP_METHOD, state.path);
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
        const parameter = schema.get(methodName)?.[index];
        if (parameter == null || !parameter.isTensor()) {
            throw new ExecuTorchException(`Program '${path}': ${methodName} output ${index} is not a tensor`);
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
            throw new ExecuTorchException('WhisperTurboPrograms has no loaded encoder program');
        }

        return this.encoderProgram;
    }

    private requireState(): ExecuTorchProgram {
        if (this.stateProgram == null) {
            throw new ExecuTorchException('WhisperTurboPrograms has no loaded state program');
        }

        return this.stateProgram;
    }

    private requireCacheLength(): number {
        if (this.cacheLength == null) {
            throw new ExecuTorchException('WhisperTurboPrograms is not loaded: call load() first');
        }

        return this.cacheLength;
    }

    private requireLoaded(dtype: ExecuTorchDType | null): ExecuTorchDType {
        if (dtype == null) {
            throw new ExecuTorchException('WhisperTurboPrograms is not loaded: call load() first');
        }

        return dtype;
    }

    private requireLoadedShape(shape: readonly number[] | null): readonly number[] {
        if (shape == null) {
            throw new ExecuTorchException('WhisperTurboPrograms is not loaded: call load() first');
        }

        return shape;
    }
}
