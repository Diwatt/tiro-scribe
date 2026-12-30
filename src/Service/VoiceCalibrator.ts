import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { VoiceCalibrationException } from '@/Exception';
import { VoiceCalibrationIssue } from '@/Exception/VoiceCalibrationIssue';
import { VoiceCalibrationRecorder } from '@/Service/VoiceCalibrationRecorder';
import { InferenceModelRegistry } from '../InferenceModel/InferenceModelRegistry';
import { Biocode } from '../InferenceModel/SpeakerRecognition/Biocode';
import { CalibrationSampleQuality } from '../InferenceModel/SpeakerRecognition/CalibrationSampleQuality';
import { ReferenceDistance } from '../InferenceModel/SpeakerRecognition/ReferenceDistance';
import { SpeakerId } from '../InferenceModel/SpeakerRecognition/SpeakerId';
import type { SpeakerVector } from '../InferenceModel/SpeakerRecognition/SpeakerVector';
import { SpeakerVectorExtractor } from '../InferenceModel/SpeakerRecognition/SpeakerVectorExtractor';

/**
 * VoiceCalibrator – Unified voice calibration service
 */
export class VoiceCalibrator {
    private modelInitialized = false;
    /** A unit-length embedding is the extractor's contract; below this norm the
     * model answered with a zero or near-zero vector - never stored. */
    public static readonly DEGENERATE_VECTOR_NORM_BELOW = 1e-6;

    public constructor(
        private readonly recorder: VoiceCalibrationRecorder,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
        private readonly runtime: InferenceModelRegistry,
        private readonly logger: AppLogger,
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
     * Convert PCM into the therapist's raw unit-length speaker embedding for
     * one capture distance - no projection, the phone owner's own voice
     * reference. The speech-quality gate applies the capture distance's
     * floor: a far capture reads a third of the close-range RMS for the same
     * voice.
     */
    public async generateBiocode(
        pcm: Float32Array,
        distance: ReferenceDistance = ReferenceDistance.Close,
    ): Promise<Biocode> {
        try {
            this.assertUsableSample(pcm, distance);
            await this.ensureModel(SpeakerId.CAPABILITY);

            const speakerVector = await this.speakerVectorExtractor.extract(pcm);
            this.assertUsableVector(speakerVector);

            return Biocode.of(speakerVector);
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
    private assertUsableSample(pcm: Float32Array, distance: ReferenceDistance): void {
        if (!this.isRealDevice) {
            return;
        }
        const quality = CalibrationSampleQuality.of(pcm, distance);
        const issue = quality.getBlockingIssue();
        if (issue !== null) {
            this.logger.warn('[VoiceCalibrator] calibration sample rejected', {
                issue,
                distance,
                nbWindows: quality.nbWindows,
                voicedMs: quality.voicedMs,
                saturationRatio: quality.saturationRatio,
            });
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
            Container.get(AppLogger),
            VoiceCalibrationRecorder.isRealDevice(),
        ),
);
