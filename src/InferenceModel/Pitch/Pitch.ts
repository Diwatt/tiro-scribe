import type { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException, PitchException } from '@/Exception';
import { AbstractInferenceModel } from '../AbstractInferenceModel';
import type { ExecuTorchProgram, ExecuTorchRuntime, ExecuTorchTensor } from '../ExecuTorch';
import type { Downloader } from '../Installation/Downloader';
import type { InferenceModelFileRole } from '../Installation/ModelArtifactStorage';
import { PitchConfig } from './PitchConfig';
import { PitchEstimate } from './PitchEstimate';

/**
 * Pitch – CREPE fundamental frequency estimation over a frozen ExecuTorch program.
 * Each call normalizes the PCM frame into a reused scratch buffer (mean-centered,
 * unit std) as torchcrepe.preprocess does; unvoiced frames return hz = 0.
 */
export class Pitch extends AbstractInferenceModel {
    public static readonly CAPABILITY = 'pitch';
    /** Floor of the per-frame standard deviation used by torchcrepe.preprocess. */
    public static readonly MIN_STANDARD_DEVIATION = 1e-10;
    private static readonly ENCODER_FILE_ROLE: InferenceModelFileRole = 'encoder';
    private static readonly CONFIG_FILE_ROLE: InferenceModelFileRole = 'config';
    private static readonly FORWARD_METHOD = 'forward';

    private activations: Float32Array = new Float32Array(0);
    private config: PitchConfig | null = null;
    private inputTensor: ExecuTorchTensor | null = null;
    private normalizedFrame: Float32Array = new Float32Array(0);
    private outputTensors: ExecuTorchTensor[] = [];
    private program: ExecuTorchProgram | null = null;

    public constructor(downloader: Downloader, executorch: ExecuTorchRuntime, logger: AppLogger) {
        super(Pitch.CAPABILITY, downloader, executorch, logger);
    }

    /** Estimate for one frame of frameSamples PCM samples; hz is 0 when unvoiced. */
    public async run(frame: Float32Array): Promise<PitchEstimate> {
        try {
            const config = this.getConfig();
            if (frame.length !== config.frameSamples) {
                throw new PitchException(`Pitch expects ${config.frameSamples} samples per frame, got ${frame.length}`);
            }
            const program = this.program;
            const inputTensor = this.inputTensor;
            const outputTensor = this.outputTensors[0];
            if (program == null || inputTensor == null || outputTensor == null) {
                throw new ExecuTorchException('Pitch workspace is not allocated: call initialize() first');
            }

            Pitch.normalizeFrameInto(this.normalizedFrame, frame);
            inputTensor.setData(this.normalizedFrame);
            await program.executeAsync(Pitch.FORWARD_METHOD, [inputTensor], this.outputTensors);
            outputTensor.getData(this.activations);

            const { binIndex, confidence } = Pitch.findPeak(this.activations);
            if (confidence < config.voicedThreshold) {
                return new PitchEstimate(0, confidence);
            }

            const hz = config.minFrequencyHz * 2 ** ((binIndex * config.centsPerBin) / 1200);
            return new PitchEstimate(hz, confidence);
        } catch (error) {
            this.logger.error('[Pitch] Inference failed', { error });
            throw error;
        }
    }

    /** Validated model parameters; requires initialize(). */
    public getConfig(): PitchConfig {
        if (this.config == null) {
            throw new PitchException('Pitch model not initialized. Call initialize() first.');
        }

        return this.config;
    }

    protected async loadBundle(): Promise<void> {
        const config = await this.loadConfig();
        await this.bundle.loadProgram(Pitch.ENCODER_FILE_ROLE);
        const program = this.bundle.getProgram(Pitch.ENCODER_FILE_ROLE);
        this.allocateWorkspace(config, program);
        this.config = config;
    }

    protected releaseBundle(): void {
        this.releaseWorkspace();
        this.config = null;
    }

    private allocateWorkspace(config: PitchConfig, program: ExecuTorchProgram): void {
        const createdTensors: ExecuTorchTensor[] = [];
        try {
            const inputTensor = this.bundle.createTensor('float32', [1, config.frameSamples]);
            createdTensors.push(inputTensor);
            const outputTensors = this.bundle.createOutputTensors(Pitch.ENCODER_FILE_ROLE, Pitch.FORWARD_METHOD);
            createdTensors.push(...outputTensors);
            const outputTensor = outputTensors[0];
            if (outputTensor == null) {
                throw new ExecuTorchException(`Pitch program declares no output for method '${Pitch.FORWARD_METHOD}'`);
            }
            this.activations = new Float32Array(Pitch.getNbElements(outputTensor.shape));
            this.inputTensor = inputTensor;
            this.normalizedFrame = new Float32Array(config.frameSamples);
            this.outputTensors = outputTensors;
            this.program = program;
        } catch (error: unknown) {
            for (const tensor of createdTensors) {
                tensor.dispose();
            }
            throw error;
        }
    }

    private static findPeak(activations: Float32Array): { binIndex: number; confidence: number } {
        let binIndex = 0;
        let confidence = 0;
        for (let index = 0; index < activations.length; index += 1) {
            if (activations[index] > confidence) {
                confidence = activations[index];
                binIndex = index;
            }
        }

        return { binIndex, confidence };
    }

    private static getNbElements(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }

    private async loadConfig(): Promise<PitchConfig> {
        const yamlText = await this.bundle.readText(Pitch.CONFIG_FILE_ROLE, 'Config');
        const config = PitchConfig.fromYamlText(yamlText);
        this.logger.debug('[Pitch] Config loaded', {
            sampleRateHz: config.sampleRateHz,
            frameSamples: config.frameSamples,
            pitchBins: config.pitchBins,
        });

        return config;
    }

    private static normalizeFrameInto(normalized: Float32Array, frame: Float32Array): void {
        let sum = 0;
        for (const sample of frame) {
            sum += sample;
        }
        const mean = sum / frame.length;
        let sumOfSquares = 0;
        for (const sample of frame) {
            const centered = sample - mean;
            sumOfSquares += centered * centered;
        }
        const standardDeviation = Math.sqrt(sumOfSquares / frame.length);
        const divisor = Math.max(standardDeviation, Pitch.MIN_STANDARD_DEVIATION);
        for (let index = 0; index < frame.length; index += 1) {
            normalized[index] = ((frame[index] as number) - mean) / divisor;
        }
    }

    private releaseWorkspace(): void {
        this.inputTensor?.dispose();
        for (const tensor of this.outputTensors) {
            tensor.dispose();
        }
        this.activations = new Float32Array(0);
        this.inputTensor = null;
        this.normalizedFrame = new Float32Array(0);
        this.outputTensors = [];
        this.program = null;
    }
}
