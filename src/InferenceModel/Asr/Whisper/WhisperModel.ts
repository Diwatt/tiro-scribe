import { ExecuTorchException } from '@/Exception';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import type { GrammarState } from './GrammarState';
import { NextTokenDecision } from './NextTokenDecision';
import { NextTokenStep } from './NextTokenStep';
import { TokenScores } from './TokenScores';

/**
 * WhisperModel – The loaded Whisper model: one encoder program (audio to
 * numbers) and one stateful program (memorize the encoded audio, then score
 * the next token over and over). It exposes the three machine operations of a
 * transcription run — encode the 30 s window, memorize it inside the program,
 * and one step returning the score of every possible next token (decode_step)
 * or the chosen token with its exact log probability (decode_step_policy: the
 * token rules run inside the graph). The memory
 * stays inside the program between calls: a run is strictly
 * encode → memorize → steps. The token choice lives in WhisperTranscriber.
 */
export class WhisperModel {
    private static readonly ENCODER_METHOD = 'forward';
    private static readonly FILL_METHOD = 'fill_cross_kv';
    private static readonly STEP_METHOD = 'decode_step';
    private static readonly POLICY_METHOD = 'decode_step_policy';
    /** The frozen model input: 30 s of float samples at 16 kHz. */
    public static readonly WAVEFORM_SAMPLES = 480_000;
    private static readonly SEEK_SHAPE: readonly number[] = [1];
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];
    private static readonly GRAMMAR_SHAPE: readonly number[] = [5];
    private static readonly CHOSEN_TOKEN_SHAPE: readonly number[] = [1];
    private static readonly LOG_PROBABILITY_SHAPE: readonly number[] = [1];

    private decision: NextTokenDecision | null = null;
    private encoderProgram: ExecuTorchProgram | null = null;
    private stateProgram: ExecuTorchProgram | null = null;
    private encodingsDtype: ExecuTorchDType | null = null;
    private encodingsShape: readonly number[] | null = null;
    private nbMemorySlots: number | null = null;
    private nextTokenStep: NextTokenStep | null = null;
    private scoresShape: readonly number[] | null = null;

    public constructor(private readonly backend: ExecuTorchBackend) {}

    public async load(encoderPath: string, statePath: string): Promise<void> {
        if (this.encoderProgram != null || this.stateProgram != null) {
            throw new ExecuTorchException('WhisperModel already holds loaded programs');
        }

        this.encoderProgram = await this.backend.loadProgram(encoderPath);
        this.stateProgram = await this.backend.loadProgram(statePath);
        this.describePrograms();
        this.nextTokenStep = new NextTokenStep(this.requireNbMemorySlots(), this.nbScores());
        this.decision = new NextTokenDecision();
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

    /** Writes the encodings into the in-program memory (`fill_cross_kv`).
     * Returns nothing: the no-copy contract — RNE would memcpy any declared
     * output (~196 MB per window) into JS for nothing. */
    public memorizeAudio(encodings: Float32Array): void {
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

    /** One next-token step (`decode_step`): feeds the token at the given
     * position and returns the score of every possible next token — the token
     * rules apply before any pick. The scores reuse one buffer: consume them
     * before the next step. */
    public scoreNextTokens(token: number, position: number): TokenScores {
        const nbMemorySlots = this.requireNbMemorySlots();
        if (position >= nbMemorySlots) {
            throw new ExecuTorchException(
                `next-token step position ${position} exceeds the program memory of ${nbMemorySlots} slots`,
            );
        }
        const nextTokenStep = this.requireNextTokenStep();
        nextTokenStep.prepare(token, position);

        const tokenTensor = this.backend.createTensor('int64', WhisperModel.TOKEN_SHAPE, nextTokenStep.getToken());
        const positionTensor = this.backend.createTensor('int64', WhisperModel.TOKEN_SHAPE, nextTokenStep.getPosition());
        const writeMaskTensor = this.backend.createTensor('float32', [nbMemorySlots], nextTokenStep.getWriteMask());
        const activeMaskTensor = this.backend.createTensor('float32', [nbMemorySlots], nextTokenStep.getActiveMask());
        const scoresTensor = this.backend.createTensor('float32', this.requireLoadedShape(this.scoresShape));

        try {
            this.requireState().execute(
                WhisperModel.STEP_METHOD,
                [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor],
                [scoresTensor],
            );

            return new TokenScores(
                this.readInto(scoresTensor, nextTokenStep.getScoresDestination(), WhisperModel.STEP_METHOD),
            );
        } finally {
            tokenTensor.dispose();
            positionTensor.dispose();
            writeMaskTensor.dispose();
            activeMaskTensor.dispose();
            scoresTensor.dispose();
        }
    }

    /** One next-token step with the choice inside the graph
     * (`decode_step_policy`): feeds the token at the given position plus the
     * five-scalar grammar state, returns the chosen token with its exact log
     * probability — every token rule applied in-graph, in the validated
     * reference order. The decision reuses one instance: consume it before the
     * next step. */
    public chooseNextToken(token: number, position: number, grammarState: GrammarState): NextTokenDecision {
        const nbMemorySlots = this.requireNbMemorySlots();
        if (position >= nbMemorySlots) {
            throw new ExecuTorchException(
                `next-token step position ${position} exceeds the program memory of ${nbMemorySlots} slots`,
            );
        }
        const nextTokenStep = this.requireNextTokenStep();
        nextTokenStep.prepare(token, position);
        nextTokenStep.prepareGrammarState(grammarState);

        const tokenTensor = this.backend.createTensor('int64', WhisperModel.TOKEN_SHAPE, nextTokenStep.getToken());
        const positionTensor = this.backend.createTensor('int64', WhisperModel.TOKEN_SHAPE, nextTokenStep.getPosition());
        const writeMaskTensor = this.backend.createTensor('float32', [nbMemorySlots], nextTokenStep.getWriteMask());
        const activeMaskTensor = this.backend.createTensor('float32', [nbMemorySlots], nextTokenStep.getActiveMask());
        const grammarTensor = this.backend.createTensor(
            'int64',
            WhisperModel.GRAMMAR_SHAPE,
            nextTokenStep.getGrammarState(),
        );
        const chosenTensor = this.backend.createTensor('int64', WhisperModel.CHOSEN_TOKEN_SHAPE);
        const logProbabilityTensor = this.backend.createTensor('float32', WhisperModel.LOG_PROBABILITY_SHAPE);

        try {
            this.requireState().execute(
                WhisperModel.POLICY_METHOD,
                [tokenTensor, positionTensor, writeMaskTensor, activeMaskTensor, grammarTensor],
                [chosenTensor, logProbabilityTensor],
            );
            const decision = this.requireDecision();
            decision.prepare(
                Number(this.readInto(chosenTensor, nextTokenStep.getChosenToken(), WhisperModel.POLICY_METHOD)[0]),
                this.readInto(logProbabilityTensor, nextTokenStep.getLogProbability(), WhisperModel.POLICY_METHOD)[0],
            );

            return decision;
        } finally {
            tokenTensor.dispose();
            positionTensor.dispose();
            writeMaskTensor.dispose();
            activeMaskTensor.dispose();
            grammarTensor.dispose();
            chosenTensor.dispose();
            logProbabilityTensor.dispose();
        }
    }

    public getNbMemorySlots(): number {
        return this.requireNbMemorySlots();
    }

    public dispose(): void {
        this.encoderProgram?.dispose();
        this.stateProgram?.dispose();
        this.encoderProgram = null;
        this.stateProgram = null;
        this.nextTokenStep = null;
        this.decision = null;
    }

    /** Reads the declared contract of both loaded programs: tensor dtypes and
     * shapes of the operations this class drives, with the rules the export
     * must honor (a memory write that returns nothing, float32 scores). */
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
        this.nbMemorySlots = this.constantShape(
            stepInputs[2],
            `${WhisperModel.STEP_METHOD} input 2`,
            state.path,
        )[0];

        const scoresOutput = this.tensorOutput(state.outputSchema, WhisperModel.STEP_METHOD, 0, state.path);
        if (scoresOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': token scores must be float32 (got '${scoresOutput.getDtype()}')`,
            );
        }
        this.scoresShape = this.constantShape(scoresOutput, WhisperModel.STEP_METHOD, state.path);

        const policyInputs = this.tensorInputs(state.inputSchema, WhisperModel.POLICY_METHOD, state.path);
        if (policyInputs.length < 5 || !policyInputs[4].isTensor()) {
            throw new ExecuTorchException(
                `State program '${state.path}': '${WhisperModel.POLICY_METHOD}' input 4 must be the grammar_state tensor ` +
                    `(i64 [5]) — re-export the bundle with the in-graph policy (option C)`,
            );
        }
        const grammarShape = this.constantShape(
            policyInputs[4],
            `${WhisperModel.POLICY_METHOD} input 4`,
            state.path,
        );
        if (grammarShape.length !== 1 || grammarShape[0] !== WhisperModel.GRAMMAR_SHAPE[0]) {
            throw new ExecuTorchException(
                `State program '${state.path}': grammar_state must be i64 [5], got [${grammarShape.join(', ')}]`,
            );
        }
        const chosenOutput = this.tensorOutput(state.outputSchema, WhisperModel.POLICY_METHOD, 0, state.path);
        if (chosenOutput.getDtype() !== 'int64') {
            throw new ExecuTorchException(
                `State program '${state.path}': the policy token must be int64 (got '${chosenOutput.getDtype()}')`,
            );
        }
        const logProbabilityOutput = this.tensorOutput(state.outputSchema, WhisperModel.POLICY_METHOD, 1, state.path);
        if (logProbabilityOutput.getDtype() !== 'float32') {
            throw new ExecuTorchException(
                `State program '${state.path}': the policy log probability must be float32 (got '${logProbabilityOutput.getDtype()}')`,
            );
        }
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

    private readInto<T extends Float32Array | BigInt64Array>(
        tensor: ExecuTorchTensor,
        destination: T,
        methodName: string,
    ): T {
        const result = tensor.getData(destination);
        if (!(result instanceof Float32Array) && !(result instanceof BigInt64Array)) {
            throw new ExecuTorchException(`ExecuTorch method '${methodName}' returned an unexpected output type`);
        }

        return result as T;
    }

    private requireDecision(): NextTokenDecision {
        if (this.decision == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.decision;
    }

    private requireNextTokenStep(): NextTokenStep {
        if (this.nextTokenStep == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.nextTokenStep;
    }

    private nbScores(): number {
        return WhisperModel.sizeOf(this.requireLoadedShape(this.scoresShape));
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

    private requireNbMemorySlots(): number {
        if (this.nbMemorySlots == null) {
            throw new ExecuTorchException('WhisperModel is not loaded: call load() first');
        }

        return this.nbMemorySlots;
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
