import type { ClusterMergePair } from './Value/ClusterMergePair';
import type { VoiceprintVector } from './Value/VoiceprintVector';
import type { VoiceClusterMembership } from './VoiceClusterMembership';

/** The squared euclidean distance matrix of the voiceprints: built once from
 * the vectors and updated in place by the minimum-variance merge formula on
 * every merge. */
export class VoiceprintDistanceMatrix {
    private constructor(private readonly distances: number[][]) {}

    public static fromVectors(vectors: readonly VoiceprintVector[]): VoiceprintDistanceMatrix {
        const distances = vectors.map((left) =>
            vectors.map((right) => VoiceprintDistanceMatrix.getSquaredDistance(left, right)),
        );

        return new VoiceprintDistanceMatrix(distances);
    }

    public getDistance(first: number, second: number): number {
        return this.distances[first][second];
    }

    public getNbSlots(): number {
        return this.distances.length;
    }

    public updateAfterMerge(pair: ClusterMergePair, membership: VoiceClusterMembership): void {
        for (let other = 0; other < this.distances.length; other += 1) {
            if (this.isUpdatedSlot(other, pair, membership)) {
                this.updateDistanceTowards(other, pair, membership);
            }
        }
    }

    private getMergedClusterDistance(
        other: number,
        pair: ClusterMergePair,
        membership: VoiceClusterMembership,
    ): number {
        const firstSize = membership.getSize(pair.firstCluster);
        const secondSize = membership.getSize(pair.secondCluster);
        const otherSize = membership.getSize(other);
        const mergedSize = firstSize + secondSize;
        const firstContribution = (firstSize + otherSize) * this.getDistance(pair.firstCluster, other);
        const secondContribution = (secondSize + otherSize) * this.getDistance(pair.secondCluster, other);
        const mergedPenalty = otherSize * pair.distance;
        const totalWeight = mergedSize + otherSize;

        return (firstContribution + secondContribution - mergedPenalty) / totalWeight;
    }

    private isUpdatedSlot(slot: number, pair: ClusterMergePair, membership: VoiceClusterMembership): boolean {
        return membership.isActive(slot) && slot !== pair.firstCluster && slot !== pair.secondCluster;
    }

    private setDistanceBetween(first: number, second: number, distance: number): void {
        this.distances[first][second] = distance;
        this.distances[second][first] = distance;
    }

    private static getSquaredDistance(left: VoiceprintVector, right: VoiceprintVector): number {
        let sum = 0;
        for (let dimension = 0; dimension < left.values.length; dimension += 1) {
            const gap = left.values[dimension] - right.values[dimension];
            sum += gap * gap;
        }

        return sum;
    }

    private updateDistanceTowards(other: number, pair: ClusterMergePair, membership: VoiceClusterMembership): void {
        const updatedDistance = this.getMergedClusterDistance(other, pair, membership);
        this.setDistanceBetween(pair.firstCluster, other, updatedDistance);
    }
}
