import { ExecuTorchException } from '@/Exception';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import { NextWordBuffers } from './NextWordBuffers';

/**
 * WhisperModel – The loaded Whisper model: one encoder program (audio to
 * numbers) and one stateful program (write the audio understanding into its
 * memory, then predict the next word over and over). It exposes the three
 * machine operations of a transcription run — encode the 30 s window, fill
 * the in-program memory, and one step returning the raw scores of every
 * possible next word. The memory stays inside the program between calls: a
 * run is strictly encode → fill → steps. The word-choice policy lives in
 * WhisperTranscriber.
 */
export class WhisperModel {
    private static readonly ENCODER_METHOD = 'forward';
    private static readonly FILL_METHOD = 'fill_cross_kv';
    private static readonly STEP_METHOD = 'decode_step';
    /** The frozen model input: 30 s of float samples at 16 kHz. */
    public static readonly WAVEFORM_SAMPLES = 480_000;
    private static readonly SEEK_SHAPE: readonly number[] = [1];
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];

    private encoderProgram: ExecuTorchProgram | null = null;
    private stateProgram: ExecuTorchProgram | null = null;
    private encodingsDtype: ExecuTorchDType | null = null;
    private encodingsShape: readonly number[] | null = null;
    private cacheLength: number | null = null;
    private logitsShape: readonly number[] | null = null;
    private nextWordBuffers: NextWordBuffers | null = null;

    public constructor(private readonly backend: ExecuTorchBackend) {}

    public async load(encoderPath: string, statePath: string): Promise<void> {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperModel already holds loaded programs');
        }

        this.encoderProgram = await this.backend.loadProgram(encoderPath);
        this.stateProgram = await this.backend.loadProgram(statePath);
        this.describePrograms();
        this.nextWordBuffers = new NextWordBuffers(this.requireCacheLength(), this.nbLogits());
    }

    /** Encodes the full window (float samples within [-1, 1]) and returns the encodings. */
    public encode(waveform: Float32Array): Float32Array {
        if (waveform.length !== WhisperModel.WAVEFORM_SAMPLES) {
            throw new ExecuTorchException(
                `Whisper encode expects ${WhisperModel.WAVEFORM_SAMPLES} samples, got ${waveform.length}`,
            );
        }

        const waveformTensor = this.backend.createTensor('float32', [WhisperModel.WAVEFORM_SAMPLES], waveform);
        const seekTensor = this.backend.createTensor(
            'int64',
            WhisperModel.SEEK_SHAPE,
            new BigInt64Array([0n]),
        );
        const encodingsTensor = this.backend.createTensor(
            this.requireLoaded(this.encodingsDtype),
            this.requireLoadedShape(this.encodingsShape),
        );

        try {
            this.requireEncoder().execute(
                WhisperModel.ENCODER_METHOD,
                [waveformTensor, seekTensor],
                [encodingsTensor],
            );

            return this.readFloat32(encodingsTensor, WhisperModel.ENCODER_METHOD);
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
            this.requireState().execute(WhisperModel.FILL_METHOD, [inputTensor], []);
        } finally {
            inputTensor.dispose();
        }
    }

    /** One next-word step: consumes the token at the given position and
     * returns the raw scores of every possible next word — the word-choice
     * rules apply before any pick. */
    public decodeStep(token: number, position: number): Float32Array {
        const cacheLength = this.requireCacheLength();
        if (position >= cacheLength) {
            throw new ExecuTorchException(
                `next-word step position ${position} exceeds the program cache length ${cacheLength}`,
            );
        }
        const buffers = this.requireNextWordBuffers();
        buffers.prepare(token, position);

        const tokenTensor = this.backend.createTensor('int64', WhisperModel.TOKEN_SHAPE, buffers.tokenValues);
        const positionTensor = this.backend.createTensor('int64', WhisperModel.TOKEN_SHAPE, buffers.positionValues);
        const writeMaskTensor = this.backend.createTensor('float32', [cacheLength], buffers.writeMaskValues);
        const activeMaskTensor = this.backend.createTensor('float32', [cacheLength], buffers.activeMaskValues);
        const logitsTensor = this.backend.createTensor('float32', this.requireLoadedShape(this.logitsShape));

        try {
            this.requireState().execute(
                WhisperModel.STEP_METHOD,
                [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor],
                [logitsTensor],
            );

            return this.readInto(logitsTensor, buffers.logitsValues, WhisperModel.STEP_METHOD);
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
        this.nextWordBuffers = null;
    }

    /** Reads the declared contract of both loaded programs: tensor dtypes and
     * shapes of the operations this class drives, with the rules the export
     * must honor (a memory-write that returns nothing, float32 scores). */
    private describePrograms(): void {
        const encoder = this.requireEncoder();
        this.encodingsDtype = this.tensorOutput(encoder.outputSchema, WhisperModel.ENCODER_METHOD, 0, encoder.path).getDtype();
        this.encodingsShape = this.constantShape(
            this.tensorOutput(encoder.outputSchema, WhisperModel.ENCODER_METHOD, 0, encoder.path),
            WhisperModel.ENCODER_METHOD,
            encoder.path,
        );

        const state = this.requireState();
        const fillOutputs = state.outputSchema.get(WhisperModel.FILL_METHOD);
        if (fillOutputs == null) {
            throw new ExecuTorchException(
                `State program '${state.path}' declares no method '${WhisperModel.FILL_METHOD}'`,
            );
        }
        if (fillOutputs.some((parameter) => parameter.isTensor())) {
            throw new ExecuTorchException(
                `State program '${state.path}': fill_cross_kv must return no tensor (no-copy contract, RNE would ` +
                    `memcpy every declared output to JS) — re-export with a returnless fill_cross_kv`,
            );
        }

        const stepInputs = this.tensorInputs(state.inputSchema, WhisperModel.STEP_METHOD, state.path);
        if (stepInputs.length < 3 || !stepInputs[2].isTensor()) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperModel.STEP_METHOD}' input 2 must be the write_mask tensor`,
            );
        }
        this.cacheLength = this.constantShape(
            stepInputs[2],
            `${WhisperModel.STEP_METHOD} input 2`,
            state.path,
        )[0];

        const logitsOutput = this.tensorOutput(state.outputSchema, WhisperModel.STEP_METHOD, 0, state.path);
        if (logitsOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': logits must be float32 (got '${logitsOutput.getDtype()}')`,
            );
        }
        this.logitsShape = this.constantShape(logitsOutput, WhisperModel.STEP_METHOD, state.path);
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
        const destination = new Float32Array(WhisperModel.sizeOf(tensor.shape));

        return this.readInto(tensor, destination, methodName);
    }

    private readInto(tensor: ExecuTorchTensor, destination: Float32Array, methodName: string): Float32Array {
        const result = tensor.getData(destination);
        if (!(result instanceof Float32Array)) {
            throw new ExecuTorchException(`ExecuTorch method '${methodName}' returned a non-float32 output`);
        }

        return result;
    }

    private requireNextWordBuffers(): NextWordBuffers {
        if (this.nextWordBuffers == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.nextWordBuffers;
    }

    private nbLogits(): number {
        return WhisperModel.sizeOf(this.requireLoadedShape(this.logitsShape));
    }

    private static sizeOf(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }

    private requireEncoder(): ExecuTorchProgram {
        if (this.encoderProgram == null) {
            throw new ExecuTorchException('WhisperModel has no loaded encoder program');
        }

        return this.encoderProgram;
    }

    private requireState(): ExecuTorchProgram {
        if (this.stateProgram == null) {
            throw new ExecuTorchException('WhisperModel has no loaded state program');
        }

        return this.stateProgram;
    }

    private requireCacheLength(): number {
        if (this.cacheLength == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.cacheLength;
    }

    private requireLoaded(dtype: ExecuTorchDType | null): ExecuTorchDType {
        if (dtype == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return dtype;
    }

    private requireLoadedShape(shape: readonly number[] | null): readonly number[] {
        if (shape == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return shape;
    }
}
