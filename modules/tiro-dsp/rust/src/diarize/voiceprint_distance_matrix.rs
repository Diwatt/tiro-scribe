use super::cluster_merge_pair::ClusterMergePair;
use super::voice_cluster_membership::VoiceClusterMembership;
use super::voiceprint_matrix::VoiceprintMatrix;

/// The squared euclidean distance matrix of the voiceprints: built once from
/// the vectors and updated in place by the minimum-variance merge formula on
/// every merge.
pub struct VoiceprintDistanceMatrix {
    nb_slots: usize,
    distances: Vec<f64>,
}

impl VoiceprintDistanceMatrix {
    pub fn from_matrix(source: &VoiceprintMatrix) -> Self {
        let nb_slots = source.get_nb_vectors();
        let distances = Self::build_distances_of(source);

        Self {
            nb_slots,
            distances,
        }
    }

    pub fn get_distance(&self, first: usize, second: usize) -> f64 {
        self.distances[first * self.nb_slots + second]
    }

    pub fn get_nb_slots(&self) -> usize {
        self.nb_slots
    }

    pub fn update_after_merge(&mut self, pair: &ClusterMergePair, membership: &VoiceClusterMembership) {
        for other in 0..self.nb_slots {
            if self.is_updated_slot(other, pair, membership) {
                self.update_distance_towards(other, pair, membership);
            }
        }
    }

    fn build_distances_of(source: &VoiceprintMatrix) -> Vec<f64> {
        let nb_slots = source.get_nb_vectors();
        let dimension = source.get_dimension();
        let values = source.get_values();
        let mut distances = vec![0.0_f64; nb_slots * nb_slots];
        for left in 0..nb_slots {
            let left_start = left * dimension;
            for right in (left + 1)..nb_slots {
                let right_start = right * dimension;
                let squared_distance = Self::get_squared_distance_of(
                    &values[left_start..left_start + dimension],
                    &values[right_start..right_start + dimension],
                );
                distances[left * nb_slots + right] = squared_distance;
                distances[right * nb_slots + left] = squared_distance;
            }
        }

        distances
    }

    fn get_squared_distance_of(left: &[f64], right: &[f64]) -> f64 {
        let mut sum = 0.0_f64;
        for dimension in 0..left.len() {
            let gap = left[dimension] - right[dimension];
            sum += gap * gap;
        }

        sum
    }

    fn get_merged_cluster_distance_towards(
        &self,
        other: usize,
        pair: &ClusterMergePair,
        membership: &VoiceClusterMembership,
    ) -> f64 {
        let first = pair.get_first_cluster();
        let second = pair.get_second_cluster();
        let size_first = f64::from(membership.get_size_of(first));
        let size_second = f64::from(membership.get_size_of(second));
        let size_other = f64::from(membership.get_size_of(other));
        let merged_size = size_first + size_second;
        let distance_first_other = self.get_distance(first, other);
        let distance_second_other = self.get_distance(second, other);

        let total_weight = merged_size + size_other;
        let first_contribution = (size_first + size_other) * distance_first_other;
        let second_contribution = (size_second + size_other) * distance_second_other;
        let merged_penalty = size_other * pair.get_distance();

        (first_contribution + second_contribution - merged_penalty) / total_weight
    }

    fn is_updated_slot(
        &self,
        slot: usize,
        pair: &ClusterMergePair,
        membership: &VoiceClusterMembership,
    ) -> bool {
        membership.is_active(slot)
            && slot != pair.get_first_cluster()
            && slot != pair.get_second_cluster()
    }

    fn set_distance_between(&mut self, first: usize, second: usize, distance: f64) {
        self.distances[first * self.nb_slots + second] = distance;
        self.distances[second * self.nb_slots + first] = distance;
    }

    fn update_distance_towards(
        &mut self,
        other: usize,
        pair: &ClusterMergePair,
        membership: &VoiceClusterMembership,
    ) {
        let updated = self.get_merged_cluster_distance_towards(other, pair, membership);
        self.set_distance_between(pair.get_first_cluster(), other, updated);
    }
}
