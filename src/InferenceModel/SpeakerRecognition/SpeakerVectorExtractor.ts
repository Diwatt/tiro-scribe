import { Container } from '@/Core/Container';
import { SpeakerVectorExtractionException } from '@/Exception';
import { FixedLengthBuffer } from '../ExecuTorch';
import { InferenceModelRegistry } from '../InferenceModelRegistry';
import { SpeakerId } from './SpeakerId';
import { SpeakerMelSpectrogramExtractor } from './SpeakerMelSpectrogramExtractor';
import { SpeakerVector } from './SpeakerVector';

/**
 * SpeakerVectorExtractor - one raw PCM in, one unit-length SpeakerVector out.
 * The mean-centred mel spectrogram (fbank 80) is cut into exact frozen-input
 * windows (CAM++ contract), each window is embedded and L2-normalised, and
 * the mean of the window embeddings is re-normalised. Windows shorter than
 * the frozen input are silence-padded by FixedLengthBuffer, so the speaker model
 * never sees a partial input. Windowing policy calibrated on 09/11 (Gloria
 * fixtures, desktop harness).
 */
export class SpeakerVectorExtractor {
    private isSpeakerIdModelLoaded = false;

    public constructor(
        private readonly speakerMelSpectrogramExtractor: SpeakerMelSpectrogramExtractor,
        private readonly runtime: InferenceModelRegistry,
    ) {}

    /**
     * Extract a unit-length speaker vector from raw PCM (16 kHz mono,
     * float32 in [-1, 1]).
     */
    public async extract(pcm: Float32Array): Promise<SpeakerVector> {
        try {
            await this.ensureSpeakerIdModelLoaded();

            const speakerId = await this.runtime.getModel<SpeakerId>(SpeakerId.CAPABILITY);
            const windowElements = SpeakerId.FIXED_TIME_FRAMES * speakerId.getConfig().numMelBins;
            const spectrogram = await this.speakerMelSpectrogramExtractor.extract(pcm);
            const windowEmbeddings = await this.embedSpectrogramWindows(speakerId, spectrogram, windowElements);

            if (windowEmbeddings.length === 0) {
                throw new SpeakerVectorExtractionException('PCM too short for speaker embedding');
            }

            const meanEmbedding = SpeakerVectorExtractor.averageVectors(windowEmbeddings);
            const confidence = Math.min(1, Math.sqrt(meanEmbedding.reduce((sum, value) => sum + value * value, 0)));

            return new SpeakerVector(SpeakerVectorExtractor.normalizeToUnitLength(meanEmbedding), confidence);
        } catch (error) {
            if (error instanceof SpeakerVectorExtractionException) {
                throw error;
            }

            throw new SpeakerVectorExtractionException(
                `Failed to extract speaker vector: ${error}`,
                error instanceof Error ? error : new Error(String(error)),
            );
        }
    }

    /**
     * Release model resources.
     */
    public async dispose(): Promise<void> {
        if (this.isSpeakerIdModelLoaded) {
            await this.runtime.dispose();
            this.isSpeakerIdModelLoaded = false;
        }
    }

    /**
     * Load the speaker_id model once; later calls reuse the loaded bundle.
     */
    private async ensureSpeakerIdModelLoaded(): Promise<void> {
        if (!this.isSpeakerIdModelLoaded) {
            await this.runtime.load(SpeakerId.CAPABILITY);
            this.isSpeakerIdModelLoaded = true;
        }
    }

    /** Embeds consecutive spectrogram windows (500 frames each); every window embedding is unit-length. */
    private async embedSpectrogramWindows(
        speakerId: SpeakerId,
        spectrogram: Float32Array,
        windowElements: number,
    ): Promise<number[][]> {
        const windowEmbeddings: number[][] = [];
        for (let offset = 0; offset < spectrogram.length; offset += windowElements) {
            const window = FixedLengthBuffer.fit(
                spectrogram.subarray(offset, offset + windowElements),
                windowElements,
            );
            const rawEmbedding = await speakerId.run(window);
            windowEmbeddings.push(SpeakerVectorExtractor.normalizeToUnitLength(rawEmbedding));
        }

        return windowEmbeddings;
    }

    private static averageVectors(vectors: number[][]): number[] {
        const mean = new Array<number>(vectors[0].length).fill(0);
        for (const vector of vectors) {
            for (let index = 0; index < mean.length; index += 1) {
                mean[index] += vector[index];
            }
        }

        return mean.map((value) => value / vectors.length);
    }

    private static normalizeToUnitLength(vector: number[]): number[] {
        const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
        if (magnitude === 0) {
            return vector;
        }

        return vector.map((value) => value / magnitude);
    }
}

// Register with Container for production use
Container.register(
    SpeakerVectorExtractor,
    () => new SpeakerVectorExtractor(Container.get(SpeakerMelSpectrogramExtractor), Container.get(InferenceModelRegistry)),
);
