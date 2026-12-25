use super::closest_cluster_pair_finder::ClosestClusterPairFinder;
use super::cluster_merge_pair::ClusterMergePair;
use super::two_voice_clusterer::TwoVoiceClusterer;
use super::voice_cluster_membership::VoiceClusterMembership;
use super::voiceprint_distance_matrix::VoiceprintDistanceMatrix;
use super::voiceprint_matrix::VoiceprintMatrix;

/// One two-voice clustering pass: the distance matrix, the closest-pair finder
/// and the cluster membership advance together until two voices remain, then
/// the clusters project onto the original phrase order.
pub struct TwoVoiceClustering {
    distances: VoiceprintDistanceMatrix,
    closest_pair_finder: ClosestClusterPairFinder,
    membership: VoiceClusterMembership,
}

impl TwoVoiceClustering {
    pub fn from_matrix(source: &VoiceprintMatrix) -> Self {
        let distances = VoiceprintDistanceMatrix::from_matrix(source);
        let closest_pair_finder = ClosestClusterPairFinder::from_distances(&distances);
        let membership = VoiceClusterMembership::from_nb_slots(source.get_nb_vectors());

        Self {
            distances,
            closest_pair_finder,
            membership,
        }
    }

    pub fn cluster_sides(mut self) -> Vec<u8> {
        while self.membership.get_active_count() > TwoVoiceClusterer::VOICE_COUNT {
            let Some(pair) = self.find_closest_pair() else {
                break;
            };
            self.merge_pair(&pair);
        }

        self.membership.get_cluster_sides()
    }

    fn find_closest_pair(&mut self) -> Option<ClusterMergePair> {
        self.closest_pair_finder
            .find_closest_pair(&self.distances, &self.membership)
    }

    fn merge_pair(&mut self, pair: &ClusterMergePair) {
        self.distances.update_after_merge(pair, &self.membership);
        self.closest_pair_finder
            .push_merged_distances(pair, &self.distances, &self.membership);
        self.membership.apply_merge(pair);
    }
}
