import { VoiceCentroidPair } from '@/Pipeline/Diarize/Value/VoiceCentroidPair';
import { VoiceprintVector } from '@/Pipeline/Diarize/Value/VoiceprintVector';

const vectorOf = (values: readonly number[]): VoiceprintVector => VoiceprintVector.fromValues(values);

describe(VoiceCentroidPair, () => {
    it('separates two well-formed voice groups', () => {
        const centroids = VoiceCentroidPair.of([vectorOf([1, 0]), vectorOf([0.99, 0.01]), vectorOf([0, 1]), vectorOf([0.01, 0.99])]);

        expect(centroids?.getCosineBetween()).toBeLessThan(0.05);
    });

    it('places each voiceprint on its own side', () => {
        const centroids = VoiceCentroidPair.of([vectorOf([1, 0]), vectorOf([0, 1])]);

        expect(centroids?.getCluster(vectorOf([1, 0.05]))).toBe(centroids?.getCluster(vectorOf([1, 0])));
        expect(centroids?.getCluster(vectorOf([0.05, 1]))).toBe(centroids?.getCluster(vectorOf([0, 1])));
    });

    it('exposes the centroid of each cluster', () => {
        const centroids = VoiceCentroidPair.of([vectorOf([1, 0]), vectorOf([0, 1])]);
        const cluster = centroids?.getCluster(vectorOf([1, 0]));

        expect(centroids?.getCentroid(cluster as never).getCosine(vectorOf([1, 0]))).toBeCloseTo(1);
    });

    it('returns null below two voiceprints', () => {
        expect(VoiceCentroidPair.of([vectorOf([1, 0])])).toBeNull();
    });

    it('is deterministic for the same input', () => {
        const vectors = [vectorOf([1, 0]), vectorOf([0, 1]), vectorOf([0.9, 0.1])];
        const first = VoiceCentroidPair.of(vectors);
        const second = VoiceCentroidPair.of(vectors);

        expect(first?.getCosineBetween()).toBeCloseTo(second?.getCosineBetween() as number, 10);
    });
});
