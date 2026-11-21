import type { Biocode } from './Biocode';
import type { BiocodeFactory } from './BiocodeFactory';
import type { SpeakerVector } from './SpeakerVector';
import type { SpeakerVectorExtractor } from './SpeakerVectorExtractor';

/**
 * BiocodeGenerator - High-level service for processing audio and creating biocodes
 *
 * This service combines SpeakerVectorExtractor (for extracting speaker vectors from audio)
 * and BiocodeFactory (for projecting vectors through therapist's projection matrix)
 * to provide a simple interface: audio path + projection matrix → Biocode
 */
export class BiocodeGenerator {
    public constructor(
        private readonly biocodeFactory: BiocodeFactory,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
    ) {}

    /**
     * Create biocode from an existing speaker vector
     * @param speakerVector - Already extracted speaker vector
     * @param projectionMatrix - Therapist's projection matrix
     * @returns Biocode with projected vector and metadata
     */
    public generateFromSpeakerVector(speakerVector: SpeakerVector, projectionMatrix: number[][]): Biocode {
        return this.biocodeFactory.create(speakerVector, projectionMatrix);
    }

    /**
     * Extract speaker vector from in-memory PCM (without projection)
     * Useful for testing or when you need the raw vector
     * @param pcm - PCM data captured entirely in memory
     * @returns SpeakerVector with embedding and confidence
     */
    public async extractSpeakerVector(pcm: Float32Array): Promise<SpeakerVector> {
        return await this.speakerVectorExtractor.extract(pcm);
    }

    /**
     * Process in-memory PCM audio and create a biocode
     * @param pcm - PCM data captured entirely in memory
     * @param projectionMatrix - Therapist's projection matrix (from master key)
     * @returns Biocode with projected vector and metadata
     */
    public async generateFromAudio(pcm: Float32Array, projectionMatrix: number[][]): Promise<Biocode> {
        const speakerVector = await this.extractSpeakerVector(pcm);
        return this.biocodeFactory.create(speakerVector, projectionMatrix);
    }
}
