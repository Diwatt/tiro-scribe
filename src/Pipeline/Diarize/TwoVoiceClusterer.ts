import { TiroDsp, TiroDspUnavailableException } from 'tiro-dsp';
import { PipelineException } from '@/Exception';
import { TwoVoiceClustering } from './TwoVoiceClustering';
import type { VoiceprintVector } from './Value/PhraseVoiceprint';

/**
 * TwoVoiceClusterer - the pure clustering behind the voice split:
 * minimum-variance agglomeration over the voiceprints cut at two voices, then
 * the median smoothing of the side sequence. It follows the dense groups
 * instead of outlier phrases; the native TiroDsp clusterer runs the same
 * algorithm and the TypeScript reference below takes over when it is absent.
 */
export class TwoVoiceClusterer {
    public static readonly VOICE_COUNT = 2;

    /** Clusters the vectors at two voices and projects the clusters onto the
     * phrase stream: one side per cluster, in the original order. */
    public static getClusterSidesOf(vectors: readonly VoiceprintVector[]): number[] {
        if (vectors.length <= TwoVoiceClusterer.VOICE_COUNT) {
            return TwoVoiceClusterer.getClusterSidesWithTypeScript(vectors);
        }
        const dimension = vectors[0].length;
        if (dimension === 0) {
            return TwoVoiceClusterer.getClusterSidesWithTypeScript(vectors);
        }
        try {
            const flattened = TwoVoiceClusterer.getFlattenedVectorsOf(vectors, dimension);
            const sides = new TiroDsp().splitVoiceprintsInTwoVoices(flattened, dimension);
            if (sides.length !== vectors.length) {
                throw new PipelineException(
                    `TiroDsp returned ${sides.length} cluster sides for ${vectors.length} voiceprints`,
                );
            }

            return Array.from(sides);
        } catch (error: unknown) {
            if (!(error instanceof TiroDspUnavailableException)) {
                throw error;
            }

            return TwoVoiceClusterer.getClusterSidesWithTypeScript(vectors);
        }
    }

    /** The side sequence after the majority vote: each phrase takes the
     * majority voice of its neighbourhood, a tie keeping the phrase's own
     * side. The window runs over the phrases in stream order, so isolated
     * flips are repaired while genuine runs of two phrases survive - the
     * patient's short turns stay visible. */
    public static getSmoothedSidesOf(sides: readonly number[], medianWindowPhrases: number): number[] {
        const half = Math.floor(medianWindowPhrases / 2);
        return sides.map((side, index) => {
            const window = sides.slice(Math.max(0, index - half), index + half + 1);
            const nbOnes = window.reduce((sum, value) => sum + value, 0);
            if (nbOnes * 2 > window.length) {
                return 1;
            }
            if (nbOnes * 2 < window.length) {
                return 0;
            }

            return side;
        });
    }

    private static getClusterSidesWithTypeScript(vectors: readonly VoiceprintVector[]): number[] {
        return TwoVoiceClustering.fromVectors(vectors, TwoVoiceClusterer.VOICE_COUNT).clusterSides();
    }

    private static getFlattenedVectorsOf(vectors: readonly VoiceprintVector[], dimension: number): Float64Array {
        const flattened = new Float64Array(vectors.length * dimension);
        vectors.forEach((vector, index) => {
            if (vector.length !== dimension) {
                throw new PipelineException(
                    `Voiceprint ${index} carries ${vector.length} dimensions, expected ${dimension}`,
                );
            }
            flattened.set(vector, index * dimension);
        });

        return flattened;
    }
}
