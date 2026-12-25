import { ClosestClusterPairFinder } from './ClosestClusterPairFinder';
import type { ClusterMergePair } from './Value/ClusterMergePair';
import type { VoiceprintVector } from './Value/PhraseVoiceprint';
import { VoiceClusterMembership } from './VoiceClusterMembership';
import { VoiceprintDistanceMatrix } from './VoiceprintDistanceMatrix';

/** One two-voice clustering pass: the distance matrix, the closest-pair finder
 * and the cluster membership advance together until two voices remain. */
export class TwoVoiceClustering {
    private constructor(
        private readonly distances: VoiceprintDistanceMatrix,
        private readonly closestPairFinder: ClosestClusterPairFinder,
        private readonly membership: VoiceClusterMembership,
        private readonly voiceCount: number,
    ) {}

    public static fromVectors(vectors: readonly VoiceprintVector[], voiceCount: number): TwoVoiceClustering {
        return new TwoVoiceClustering(
            VoiceprintDistanceMatrix.fromVectors(vectors),
            new ClosestClusterPairFinder(),
            VoiceClusterMembership.fromNbSlots(vectors.length),
            voiceCount,
        );
    }

    public clusterSides(): number[] {
        while (this.membership.getNbActiveClusters() > this.voiceCount) {
            const pair = this.closestPairFinder.findClosestPair(this.distances, this.membership);
            if (pair === null) {
                break;
            }
            this.mergePair(pair);
        }

        return this.membership.getClusterSides();
    }

    private mergePair(pair: ClusterMergePair): void {
        this.distances.updateAfterMerge(pair, this.membership);
        this.membership.applyMerge(pair);
    }
}
