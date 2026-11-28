/**
 * VoiceCalibrator – Unified voice calibration service
 */

import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { VoiceCalibrationException } from '@/Exception';
import { VoiceCalibrationIssue } from '@/Exception/VoiceCalibrationIssue';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { VoiceCalibrationRecorder } from '@/Service/VoiceCalibrationRecorder';
import { InferenceModelRegistry } from '../InferenceModelRegistry';
import type { Biocode } from './Biocode';
import { BiocodeFactory } from './BiocodeFactory';
import { CalibrationSampleQuality } from './CalibrationSampleQuality';
import { SpeakerId } from './SpeakerId';
import type { SpeakerVector } from './SpeakerVector';
import { SpeakerVectorExtractor } from './SpeakerVectorExtractor';

export class VoiceCalibrator {
    private modelInitialized = false;
    /** A unit-length embedding is the extractor's contract; below this norm the
     * model answered with a zero or near-zero vector - never stored. */
    public static readonly DEGENERATE_VECTOR_NORM_BELOW = 1e-6;

    public constructor(
        private readonly recorder: VoiceCalibrationRecorder,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
        private readonly runtime: InferenceModelRegistry,
        private readonly biocodeFactory: BiocodeFactory,
        private readonly logger: AppLogger,
        private readonly projectionMatrixFactory: ProjectionMatrixFactory,
        private readonly isRealDevice: boolean,
    ) {}

    /**
     * Perform voice calibration in two phases:
     *   1. record and decrypt a voice sample to PCM
     *   2. extract speaker embedding + project to a Biocode
     *
     * These steps are split so callers can show UI progress for each stage.
     */
    public async captureVoiceSample(durationMs: number): Promise<Float32Array> {
        try {
            // recording does not require the model to be loaded
            await this.recorder.capture(durationMs);
            return await this.recorder.getPcm();
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : undefined;
            const errorStack = error instanceof Error ? error.stack : undefined;
            interface WithOriginalError {
                originalError?: unknown;
            }
            const originalError = (error as WithOriginalError).originalError;
            const originalErrorStack = originalError instanceof Error ? originalError.stack : undefined;

            this.logger.error('[VoiceCalibrator] captureVoiceSample failed', {
                error,
                message: errorMessage,
                stack: errorStack,
                originalStack: originalErrorStack,
                durationMs,
            });

            throw error;
        }
    }

    /**
     * Convert PCM into a Biocode using the speaker embedding model and projection.
     */
    public async generateBiocode(masterKey: string, pcm: Float32Array): Promise<Biocode> {
        try {
            this.assertUsableSample(pcm);
            await this.ensureModel(SpeakerId.CAPABILITY);

            // Extract speaker vector from PCM
            const speakerVector = await this.speakerVectorExtractor.extract(pcm);
            this.assertUsableVector(speakerVector);

            // Generate projection matrix based on master key and vector length
            const projectionMatrix = this.projectionMatrixFactory.create(masterKey, speakerVector.vector.length);

            return this.biocodeFactory.create(speakerVector, projectionMatrix);
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : undefined;
            const errorStack = error instanceof Error ? error.stack : undefined;
            interface WithOriginalError {
                originalError?: unknown;
            }
            const originalError = (error as WithOriginalError).originalError;
            const originalErrorStack = originalError instanceof Error ? originalError.stack : undefined;

            this.logger.error('[VoiceCalibrator] generateBiocode failed', {
                error,
                message: errorMessage,
                stack: errorStack,
                originalStack: originalErrorStack,
            });

            throw error;
        }
    }

    /**
     /** Ensure the ONNX model session for the given capability is ready.
     * The runtime handles downloads and session caching directly.
     */
    private async ensureModel(capability: string): Promise<void> {
        if (this.modelInitialized) {
            return;
        }

        await this.runtime.load(capability);
        this.modelInitialized = true;
    }

    /** The speech and clipping gate runs only on a real device: the emulator
     * microphone feeds silence and calibration stays usable there - the same
     * tolerance the recorder applies to a short capture. */
    private assertUsableSample(pcm: Float32Array): void {
        if (!this.isRealDevice) {
            return;
        }
        const issue = CalibrationSampleQuality.of(pcm).getBlockingIssue();
        if (issue !== null) {
            throw new VoiceCalibrationException(issue, `The calibration sample was rejected: ${issue}`);
        }
    }

    /** A degenerate embedding is rejected everywhere: a zero or non-finite
     * biocode would poison the diarization matching silently. */
    private assertUsableVector(speakerVector: SpeakerVector): void {
        const vector = speakerVector.vector;
        const isFiniteVector = vector.every((value) => Number.isFinite(value));
        const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
        if (vector.length === 0 || !isFiniteVector || norm < VoiceCalibrator.DEGENERATE_VECTOR_NORM_BELOW) {
            throw new VoiceCalibrationException(
                VoiceCalibrationIssue.DegenerateVector,
                'The speaker model produced an unusable embedding',
            );
        }
    }
}

// Register with Container for production use
Container.register(
    VoiceCalibrator,
    () =>
        new VoiceCalibrator(
            Container.get(VoiceCalibrationRecorder),
            Container.get(SpeakerVectorExtractor),
            Container.get(InferenceModelRegistry),
            new BiocodeFactory(),
            Container.get(AppLogger),
            Container.get(ProjectionMatrixFactory),
            VoiceCalibrationRecorder.isRealDevice(),
        ),
);
