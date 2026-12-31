#[cfg(kani)]
mod kani_proofs {
    use tiro_dsp::diarize::cluster_merge_pair::ClusterMergePair;
    use tiro_dsp::diarize::voice_cluster_membership::VoiceClusterMembership;
    use tiro_dsp::diarize::voiceprint_distance_matrix::VoiceprintDistanceMatrix;
    use tiro_dsp::diarize::voiceprint_matrix::VoiceprintMatrix;

    /// Fixed finite payload: the bounds under proof only depend on the sizes.
    fn fixed_matrix(nb_vectors: usize, dimension: usize) -> VoiceprintMatrix {
        let mut bytes: Vec<u8> = Vec::new();
        for index in 0..(nb_vectors * dimension) {
            let value = (index + 1) as f64;
            bytes.extend_from_slice(&value.to_le_bytes());
        }

        VoiceprintMatrix::from_little_endian(&bytes, dimension as i64).unwrap()
    }

    fn assert_distance_reads_stay_inside(nb_vectors: usize, dimension: usize) {
        let matrix = fixed_matrix(nb_vectors, dimension);
        let distances = VoiceprintDistanceMatrix::from_matrix(&matrix);
        assert_eq!(distances.get_nb_slots(), nb_vectors);
        let first: usize = kani::any();
        let second: usize = kani::any();
        kani::assume(first < nb_vectors && second < nb_vectors);

        let _ = distances.get_distance(first, second);
    }

    fn assert_update_after_merge_stays_inside(nb_slots: usize, dimension: usize) {
        let matrix = fixed_matrix(nb_slots, dimension);
        let mut distances = VoiceprintDistanceMatrix::from_matrix(&matrix);
        let membership = VoiceClusterMembership::from_nb_slots(nb_slots);
        let first: usize = kani::any();
        let second: usize = kani::any();
        kani::assume(first < nb_slots && second < nb_slots && first != second);
        let pair = ClusterMergePair::new(first, second, distances.get_distance(first, second));

        distances.update_after_merge(&pair, &membership);

        assert_eq!(distances.get_nb_slots(), nb_slots);
        let other: usize = kani::any();
        kani::assume(other < nb_slots);
        let _ = distances.get_distance(first, other);
    }

    #[kani::proof]
    #[kani::unwind(4)]
    fn distance_reads_stay_inside_the_matrix_0x1() {
        assert_distance_reads_stay_inside(0, 1);
    }

    #[kani::proof]
    #[kani::unwind(6)]
    fn distance_reads_stay_inside_the_matrix_1x1() {
        assert_distance_reads_stay_inside(1, 1);
    }

    #[kani::proof]
    #[kani::unwind(8)]
    fn distance_reads_stay_inside_the_matrix_2x1() {
        assert_distance_reads_stay_inside(2, 1);
    }

    #[kani::proof]
    #[kani::unwind(14)]
    fn distance_reads_stay_inside_the_matrix_3x2() {
        assert_distance_reads_stay_inside(3, 2);
    }

    #[kani::proof]
    #[kani::unwind(10)]
    fn update_after_merge_never_panics_on_2_vectors_of_1_value() {
        assert_update_after_merge_stays_inside(2, 1);
    }

    #[kani::proof]
    #[kani::unwind(16)]
    fn update_after_merge_never_panics_on_3_vectors_of_2_values() {
        assert_update_after_merge_stays_inside(3, 2);
    }
}
