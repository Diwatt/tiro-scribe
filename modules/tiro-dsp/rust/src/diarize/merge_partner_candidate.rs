use std::cmp::Ordering;

/// One partner offered to a row heap: its squared distance and slot. The heap
/// pops the smallest (distance, partner) pair, the reference tie-break.
#[derive(Clone, Copy, Debug)]
pub struct MergePartnerCandidate {
    distance: f64,
    partner: usize,
}

impl MergePartnerCandidate {
    pub fn new(distance: f64, partner: usize) -> Self {
        Self { distance, partner }
    }

    pub fn get_distance(&self) -> f64 {
        self.distance
    }

    pub fn get_partner(&self) -> usize {
        self.partner
    }
}

impl PartialEq for MergePartnerCandidate {
    fn eq(&self, other: &Self) -> bool {
        self.distance.to_bits() == other.distance.to_bits() && self.partner == other.partner
    }
}

impl Eq for MergePartnerCandidate {}

impl PartialOrd for MergePartnerCandidate {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for MergePartnerCandidate {
    fn cmp(&self, other: &Self) -> Ordering {
        other
            .distance
            .total_cmp(&self.distance)
            .then_with(|| other.partner.cmp(&self.partner))
    }
}
