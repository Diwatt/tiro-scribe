/// The two active clusters chosen for the next merge and their squared
/// distance.
#[derive(Clone, Copy, Debug)]
pub struct ClusterMergePair {
    first_cluster: usize,
    second_cluster: usize,
    distance: f64,
}

impl ClusterMergePair {
    pub fn new(first_cluster: usize, second_cluster: usize, distance: f64) -> Self {
        Self {
            first_cluster,
            second_cluster,
            distance,
        }
    }

    pub fn get_distance(&self) -> f64 {
        self.distance
    }

    pub fn get_first_cluster(&self) -> usize {
        self.first_cluster
    }

    pub fn get_second_cluster(&self) -> usize {
        self.second_cluster
    }
}
