use std::cmp::Ordering;
use std::collections::BinaryHeap;

use super::cluster_merge_pair::ClusterMergePair;
use super::merge_partner_candidate::MergePartnerCandidate;
use super::voice_cluster_membership::VoiceClusterMembership;
use super::voiceprint_distance_matrix::VoiceprintDistanceMatrix;

/// Finds the active cluster pair with the smallest squared distance: one
/// min-heap per row with lazy invalidation keeps each search logarithmic in
/// the active pairs while preserving the reference lexicographic tie-breaking.
pub struct ClosestClusterPairFinder {
    candidates: Vec<BinaryHeap<MergePartnerCandidate>>,
}

impl ClosestClusterPairFinder {
    pub fn from_distances(distances: &VoiceprintDistanceMatrix) -> Self {
        let nb_slots = distances.get_nb_slots();
        let mut candidates = Vec::with_capacity(nb_slots);
        for row in 0..nb_slots {
            let mut heap = BinaryHeap::new();
            for partner in (row + 1)..nb_slots {
                heap.push(MergePartnerCandidate::new(
                    distances.get_distance(row, partner),
                    partner,
                ));
            }
            candidates.push(heap);
        }

        Self { candidates }
    }

    pub fn find_closest_pair(
        &mut self,
        distances: &VoiceprintDistanceMatrix,
        membership: &VoiceClusterMembership,
    ) -> Option<ClusterMergePair> {
        let mut best: Option<ClusterMergePair> = None;
        for row in 0..self.candidates.len() {
            if !membership.is_active(row) {
                continue;
            }
            let Some(candidate) = self.get_row_best_of(row, distances, membership) else {
                continue;
            };
            let pair = ClusterMergePair::new(row, candidate.get_partner(), candidate.get_distance());
            if Self::is_better_pair(&pair, best.as_ref()) {
                best = Some(pair);
            }
        }

        best
    }

    pub fn push_merged_distances(
        &mut self,
        pair: &ClusterMergePair,
        distances: &VoiceprintDistanceMatrix,
        membership: &VoiceClusterMembership,
    ) {
        let first = pair.get_first_cluster();
        let second = pair.get_second_cluster();
        for other in 0..distances.get_nb_slots() {
            if !membership.is_active(other) || other == first || other == second {
                continue;
            }
            let row = other.min(first);
            let partner = other.max(first);
            self.push_candidate(row, partner, distances);
        }
    }

    fn get_row_best_of(
        &mut self,
        row: usize,
        distances: &VoiceprintDistanceMatrix,
        membership: &VoiceClusterMembership,
    ) -> Option<MergePartnerCandidate> {
        loop {
            let top = *self.candidates[row].peek()?;
            if Self::is_valid_candidate(row, &top, distances, membership) {
                return Some(top);
            }
            self.candidates[row].pop();
        }
    }

    fn is_better_pair(candidate: &ClusterMergePair, best: Option<&ClusterMergePair>) -> bool {
        match best {
            None => true,
            Some(best_pair) => match candidate.get_distance().total_cmp(&best_pair.get_distance()) {
                Ordering::Less => true,
                Ordering::Greater => false,
                Ordering::Equal => candidate.get_first_cluster() < best_pair.get_first_cluster(),
            },
        }
    }

    fn is_valid_candidate(
        row: usize,
        candidate: &MergePartnerCandidate,
        distances: &VoiceprintDistanceMatrix,
        membership: &VoiceClusterMembership,
    ) -> bool {
        let partner = candidate.get_partner();
        partner > row
            && partner < distances.get_nb_slots()
            && membership.is_active(partner)
            && distances.get_distance(row, partner).to_bits() == candidate.get_distance().to_bits()
    }

    fn push_candidate(&mut self, row: usize, partner: usize, distances: &VoiceprintDistanceMatrix) {
        self.candidates[row].push(MergePartnerCandidate::new(
            distances.get_distance(row, partner),
            partner,
        ));
    }
}
