import { ClusterMergePair } from './Value/ClusterMergePair';
import type { VoiceClusterMembership } from './VoiceClusterMembership';
import type { VoiceprintDistanceMatrix } from './VoiceprintDistanceMatrix';

/** Finds the active cluster pair with the smallest merge distance. The scan
 * follows slot order so equal distances keep the reference first pair. */
export class ClosestClusterPairFinder {
    public findClosestPair(
        distances: VoiceprintDistanceMatrix,
        membership: VoiceClusterMembership,
    ): ClusterMergePair | null {
        let closestPair: ClusterMergePair | null = null;
        for (let left = 0; left < distances.getNbSlots(); left += 1) {
            if (!membership.isActive(left)) {
                continue;
            }
            closestPair = this.getClosestPairFromRow(left, distances, membership, closestPair);
        }

        return closestPair;
    }

    private getClosestPairFromRow(
        left: number,
        distances: VoiceprintDistanceMatrix,
        membership: VoiceClusterMembership,
        closestPair: ClusterMergePair | null,
    ): ClusterMergePair | null {
        let best = closestPair;
        for (let right = left + 1; right < distances.getNbSlots(); right += 1) {
            if (!membership.isActive(right)) {
                continue;
            }
            const distance = distances.getDistance(left, right);
            if (best === null || distance < best.distance) {
                best = new ClusterMergePair(left, right, distance);
            }
        }

        return best;
    }
}
