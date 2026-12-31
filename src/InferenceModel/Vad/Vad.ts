import type { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException, VadException } from '@/Exception';
import { AbstractInferenceModel } from '../AbstractInferenceModel';
import type { ExecuTorchProgram, ExecuTorchRuntime, ExecuTorchTensor } from '../ExecuTorch';
import type { Downloader } from '../Installation/Downloader';
import type { InferenceModelFileRole } from '../Installation/ModelArtifactStorage';
import { VadConfig } from './VadConfig';

/**
 * Vad – Silero VAD v6.3 speech activity detection over a frozen ExecuTorch program.
 * Each call feeds the recurrent state forward and returns the probability with
 * the updated state; buffers and tensors are allocated once and reused. reset()
 * zeroes the state and the sliding audio context for a new stream.
 */
export class Vad extends AbstractInferenceModel {
    public static readonly CAPABILITY = 'vad';
    private static readonly ENCODER_FILE_ROLE: InferenceModelFileRole = 'encoder';
    private static readonly CONFIG_FILE_ROLE: InferenceModelFileRole = 'config';
    private static readonly FORWARD_METHOD = 'forward';
    private static readonly STATE_BATCH = 2;
    private static readonly STATE_BATCHES = 1;

    private audioContext: Float32Array = new Float32Array(0);
    private config: VadConfig | null = null;
    private hiddenState: Float32Array = new Float32Array(0);
    private hiddenStateTensor: ExecuTorchTensor | null = null;
    private inputTensor: ExecuTorchTensor | null = null;
    private outputTensors: ExecuTorchTensor[] = [];
    private probabilityBuffer: Float32Array = new Float32Array(0);
    private program: ExecuTorchProgram | null = null;
    private programInput: Float32Array = new Float32Array(0);

    public constructor(downloader: Downloader, executorch: ExecuTorchRuntime, logger: AppLogger) {
        super(Vad.CAPABILITY, downloader, executorch, logger);
    }

    /**
     * Speech probability for one segment of PCM samples.
     * @param pcmChunk - Mono PCM float samples, exactly windowSamples long
     * @returns Speech probability in [0, 1]
     */
    public async run(pcmChunk: Float32Array): Promise<number> {
        try {
            const config = this.getConfig();
            if (pcmChunk.length !== config.windowSamples) {
                throw new VadException(`VAD expects ${config.windowSamples} samples per call, got ${pcmChunk.length}`);
            }
            const program = this.program;
            const inputTensor = this.inputTensor;
            const hiddenStateTensor = this.hiddenStateTensor;
            const probabilityOutput = this.outputTensors[0];
            const stateOutput = this.outputTensors[1];
            if (
                program == null ||
                inputTensor == null ||
                hiddenStateTensor == null ||
                probabilityOutput == null ||
                stateOutput == null
            ) {
                throw new ExecuTorchException('Vad workspace is not allocated: call initialize() first');
            }

            this.programInput.set(this.audioContext, 0);
            this.programInput.set(pcmChunk, config.contextSamples);
            inputTensor.setData(this.programInput);
            hiddenStateTensor.setData(this.hiddenState);
            await program.executeAsync(Vad.FORWARD_METHOD, [inputTensor, hiddenStateTensor], this.outputTensors);
            probabilityOutput.getData(this.probabilityBuffer);
            stateOutput.getData(this.hiddenState);
            if (config.contextSamples > 0) {
                this.audioContext.set(pcmChunk.subarray(pcmChunk.length - config.contextSamples));
            }

            return this.probabilityBuffer[0];
        } catch (error) {
            this.logger.error('[Vad] Inference failed', { error });
            throw error;
        }
    }

    /**
     * Clear the recurrent state and the audio context before analysing a new audio stream.
     */
    public reset(): void {
        this.getConfig();
        this.hiddenState.fill(0);
        this.audioContext.fill(0);
    }

    /**
     * Validated model parameters, available after initialize().
     * @throws {VadException} If the model is not initialized yet
     */
    public getConfig(): VadConfig {
        if (this.config == null) {
            throw new VadException('VAD model not initialized. Call initialize() first.');
        }

        return this.config;
    }

    protected async loadBundle(): Promise<void> {
        const config = await this.loadConfig();
        await this.bundle.loadProgram(Vad.ENCODER_FILE_ROLE);
        const program = this.bundle.getProgram(Vad.ENCODER_FILE_ROLE);
        this.allocateWorkspace(config, program);
        this.config = config;
    }

    protected releaseBundle(): void {
        this.releaseWorkspace();
        this.config = null;
    }

    private allocateWorkspace(config: VadConfig, program: ExecuTorchProgram): void {
        const createdTensors: ExecuTorchTensor[] = [];
        try {
            const programSamples = config.contextSamples + config.windowSamples;
            const inputTensor = this.bundle.createTensor('float32', [1, programSamples]);
            createdTensors.push(inputTensor);
            const stateShape = [Vad.STATE_BATCH, Vad.STATE_BATCHES, config.hiddenSize];
            const hiddenStateTensor = this.bundle.createTensor('float32', stateShape);
            createdTensors.push(hiddenStateTensor);
            const outputTensors = this.bundle.createOutputTensors(Vad.ENCODER_FILE_ROLE, Vad.FORWARD_METHOD);
            createdTensors.push(...outputTensors);
            const probabilityOutput = outputTensors[0];
            const stateOutput = outputTensors[1];
            if (probabilityOutput == null || stateOutput == null) {
                throw new ExecuTorchException(
                    `Vad program must declare the probability and hidden state outputs for method '${Vad.FORWARD_METHOD}'`,
                );
            }
            this.audioContext = new Float32Array(config.contextSamples);
            this.hiddenState = new Float32Array(Vad.STATE_BATCH * Vad.STATE_BATCHES * config.hiddenSize);
            this.hiddenStateTensor = hiddenStateTensor;
            this.inputTensor = inputTensor;
            this.outputTensors = outputTensors;
            this.probabilityBuffer = new Float32Array(Vad.getNbElements(probabilityOutput.shape));
            this.program = program;
            this.programInput = new Float32Array(programSamples);
        } catch (error: unknown) {
            for (const tensor of createdTensors) {
                tensor.dispose();
            }
            throw error;
        }
    }

    private static getNbElements(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }

    private async loadConfig(): Promise<VadConfig> {
        const yamlText = await this.bundle.readText(Vad.CONFIG_FILE_ROLE, 'Config');
        const config = VadConfig.fromYamlText(yamlText);
        this.logger.debug('[Vad] Config loaded', {
            sampleRateHz: config.sampleRateHz,
            windowSamples: config.windowSamples,
            hiddenSize: config.hiddenSize,
        });

        return config;
    }

    private releaseWorkspace(): void {
        this.inputTensor?.dispose();
        this.hiddenStateTensor?.dispose();
        for (const tensor of this.outputTensors) {
            tensor.dispose();
        }
        this.audioContext = new Float32Array(0);
        this.hiddenState = new Float32Array(0);
        this.hiddenStateTensor = null;
        this.inputTensor = null;
        this.outputTensors = [];
        this.probabilityBuffer = new Float32Array(0);
        this.program = null;
        this.programInput = new Float32Array(0);
    }
}
