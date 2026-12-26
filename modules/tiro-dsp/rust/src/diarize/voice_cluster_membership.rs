use super::cluster_merge_pair::ClusterMergePair;

/// The active clusters: their sizes, active flags, merge parents and the final
/// two-voice side projection onto the original phrase order.
pub struct VoiceClusterMembership {
    sizes: Vec<u32>,
    active: Vec<bool>,
    parents: Vec<usize>,
    nb_active: usize,
}

impl VoiceClusterMembership {
    pub fn from_nb_slots(nb_slots: usize) -> Self {
        Self {
            sizes: vec![1; nb_slots],
            active: vec![true; nb_slots],
            parents: (0..nb_slots).collect(),
            nb_active: nb_slots,
        }
    }

    pub fn apply_merge(&mut self, pair: &ClusterMergePair) {
        let first = pair.get_first_cluster();
        let second = pair.get_second_cluster();
        self.sizes[first] += self.sizes[second];
        self.sizes[second] = 0;
        self.active[second] = false;
        self.parents[second] = first;
        self.nb_active -= 1;
    }

    pub fn get_active_count(&self) -> usize {
        self.nb_active
    }

    pub fn get_cluster_sides(&mut self) -> Vec<u8> {
        let mut sides = vec![0_u8; self.sizes.len()];
        let roots: Vec<usize> = (0..self.sizes.len()).filter(|slot| self.active[*slot]).collect();
        let Some(second_root) = roots.get(1).copied() else {
            return sides;
        };
        for leaf in 0..self.sizes.len() {
            if self.find_root(leaf) == second_root {
                sides[leaf] = 1;
            }
        }

        sides
    }

    pub fn get_size_of(&self, slot: usize) -> u32 {
        self.sizes[slot]
    }

    pub fn is_active(&self, slot: usize) -> bool {
        self.active[slot]
    }

    fn find_root(&mut self, leaf: usize) -> usize {
        let mut root = leaf;
        while self.parents[root] != root {
            root = self.parents[root];
        }
        let mut current = leaf;
        while self.parents[current] != root {
            let next = self.parents[current];
            self.parents[current] = root;
            current = next;
        }

        root
    }
}
