#[cfg(kani)]
mod kani_proofs {
    use tiro_dsp::diarize::cluster_merge_pair::ClusterMergePair;
    use tiro_dsp::diarize::voice_cluster_membership::VoiceClusterMembership;

    /// The clusterer only merges two distinct active clusters: under that contract
    /// the sizes, the active count and the root walk stay inside the slots.
    fn assert_merges_of_active_clusters_stay_inside(nb_slots: usize) {
        let mut membership = VoiceClusterMembership::from_nb_slots(nb_slots);
        let nb_merges: usize = kani::any();
        kani::assume(nb_merges <= nb_slots);
        for _ in 0..nb_merges {
            let first: usize = kani::any();
            let second: usize = kani::any();
            kani::assume(first < nb_slots && second < nb_slots && first != second);
            kani::assume(membership.is_active(first) && membership.is_active(second));

            membership.apply_merge(&ClusterMergePair::new(first, second, 0.0));

            assert!(membership.get_active_count() >= 1);
        }

        let total_size: u32 = (0..nb_slots).map(|slot| membership.get_size_of(slot)).sum();
        assert_eq!(total_size, nb_slots as u32);
        let sides = membership.get_cluster_sides();
        assert_eq!(sides.len(), nb_slots);
        assert!(sides.iter().all(|side| *side <= 1));
    }

    #[kani::proof]
    #[kani::unwind(8)]
    fn merges_of_active_clusters_never_panic_on_1_slot() {
        assert_merges_of_active_clusters_stay_inside(1);
    }

    #[kani::proof]
    #[kani::unwind(10)]
    fn merges_of_active_clusters_never_panic_on_2_slots() {
        assert_merges_of_active_clusters_stay_inside(2);
    }

    #[kani::proof]
    #[kani::unwind(12)]
    fn merges_of_active_clusters_never_panic_on_3_slots() {
        assert_merges_of_active_clusters_stay_inside(3);
    }

    #[kani::proof]
    #[kani::unwind(14)]
    fn merges_of_active_clusters_never_panic_on_4_slots() {
        assert_merges_of_active_clusters_stay_inside(4);
    }
}
