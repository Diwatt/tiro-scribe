import type { AppLogger } from '@/Core/AppLogger';
import { PitchException } from '@/Exception';
import { AbstractInferenceModel } from '../AbstractInferenceModel';
import type { ExecuTorchRuntime } from '../ExecuTorch';
import { ExecuTorchRunInput } from '../ExecuTorch';
import type { Downloader } from '../Installation/Downloader';
import type { InferenceModelFileRole } from '../Installation/ModelArtifactStorage';
import { PitchConfig } from './PitchConfig';
import { PitchEstimate } from './PitchEstimate';

/**
 * Pitch – CREPE fundamental frequency estimation over a frozen ExecuTorch program.
 * Each call normalizes a copy of the PCM frame (mean-centered, unit std) as
 * torchcrepe.preprocess does; unvoiced frames return hz = 0.
 */
export class Pitch extends AbstractInferenceModel {
    public static readonly CAPABILITY = 'pitch';
    /** Floor of the per-frame standard deviation used by torchcrepe.preprocess. */
    public static readonly MIN_STANDARD_DEVIATION = 1e-10;
    private static readonly ENCODER_FILE_ROLE: InferenceModelFileRole = 'encoder';
    private static readonly CONFIG_FILE_ROLE: InferenceModelFileRole = 'config';

    private config: PitchConfig | null = null;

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

            const outputs = await this.bundle.runProgram(Pitch.ENCODER_FILE_ROLE, [
                ExecuTorchRunInput.create(Pitch.getNormalizedFrame(frame), [1, config.frameSamples]),
            ]);

            const { binIndex, confidence } = Pitch.findPeak(outputs[0]);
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
        this.config = await this.loadConfig();
        await this.bundle.loadProgram(Pitch.ENCODER_FILE_ROLE);
    }

    protected releaseBundle(): void {
        this.config = null;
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

    private static getNormalizedFrame(frame: Float32Array): Float32Array {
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
        const normalized = new Float32Array(frame.length);
        for (let index = 0; index < frame.length; index += 1) {
            normalized[index] = ((frame[index] as number) - mean) / divisor;
        }

        return normalized;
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
}
