import { type TiroDsp, TiroDspUnavailableException } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException, ErrorMessage } from '@/Exception';
import { FixedLengthBuffer } from '@/InferenceModel/ExecuTorch';
import type { AsrInputNormalizer } from './AsrInputNormalizer';
import { WhisperEncoder } from './WhisperEncoder';

/**
 * AsrWaveformPreparer - the deterministic conditioning of the buffer handed to
 * Whisper (level, soft-knee limiting, frozen 30 s padding, range check). The
 * chain runs in native TiroDsp; Jest falls back to the TypeScript path once.
 */
export class AsrWaveformPreparer {
    private isNativeAvailable = true;
    private hasWarnedFallback = false;

    public constructor(
        private readonly normalizer: AsrInputNormalizer,
        private readonly dsp: TiroDsp,
        private readonly logger: AppLogger,
    ) {}

    public prepare(samples: Float32Array): Float32Array {
        if (this.isNativeAvailable) {
            try {
                return this.dsp.prepareAsrInput(samples, WhisperEncoder.WAVEFORM_SAMPLES);
            } catch (error: unknown) {
                if (!(error instanceof TiroDspUnavailableException)) {
                    throw new AsrException(ErrorMessage.describe(error), error instanceof Error ? error : undefined);
                }
                this.isNativeAvailable = false;
                this.warnFallbackOnce();
            }
        }

        return this.prepareWithTypeScript(samples);
    }

    private prepareWithTypeScript(samples: Float32Array): Float32Array {
        AsrWaveformPreparer.validateSamples(samples);
        const fitted = FixedLengthBuffer.fit(this.normalizer.normalize(samples), WhisperEncoder.WAVEFORM_SAMPLES);
        AsrWaveformPreparer.validateSamples(fitted);

        return fitted;
    }

    private warnFallbackOnce(): void {
        if (this.hasWarnedFallback) {
            return;
        }
        this.hasWarnedFallback = true;
        this.logger.warn('[AsrWaveformPreparer] TiroDsp unavailable, falling back to the TypeScript conditioner');
    }

    private static validateSamples(samples: Float32Array): void {
        for (const sample of samples) {
            if (!(sample >= -1 && sample <= 1)) {
                throw new AsrException('Whisper expects float samples within [-1, 1]');
            }
        }
    }
}
