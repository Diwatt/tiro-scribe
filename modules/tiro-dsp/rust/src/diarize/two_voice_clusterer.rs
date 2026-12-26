use super::two_voice_clustering::TwoVoiceClustering;
use super::voiceprint_matrix::VoiceprintMatrix;

/// Clusters the voiceprints into two voices and projects the clusters onto the
/// original phrase order. The squared euclidean distances, minimum-variance
/// updates and lexicographic tie-breaking match the TypeScript reference.
pub struct TwoVoiceClusterer;

impl TwoVoiceClusterer {
    pub const VOICE_COUNT: usize = 2;

    pub fn new() -> Self {
        Self
    }

    pub fn cluster_sides(&self, matrix: &VoiceprintMatrix) -> Vec<u8> {
        TwoVoiceClustering::from_matrix(matrix).cluster_sides()
    }
}
