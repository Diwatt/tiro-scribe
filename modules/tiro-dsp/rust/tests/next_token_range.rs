use tiro_dsp::whisper::decoding::next_token_range::NextTokenRange;

#[test]
fn exposes_the_four_bounds() {
    let range = NextTokenRange::new(1, 2, 3, 4);

    assert_eq!(range.get_text_first_id(), 1);
    assert_eq!(range.get_text_end_id(), 2);
    assert_eq!(range.get_timestamps_first_id(), 3);
    assert_eq!(range.get_timestamps_end_id(), 4);
}

#[test]
fn opens_the_whole_vocabulary_as_text() {
    let range = NextTokenRange::allow_all(51_866);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_text_end_id(), 51_866);
    assert_eq!(range.get_timestamps_first_id(), 0);
    assert_eq!(range.get_timestamps_end_id(), 0);
}

#[test]
fn closes_the_timestamp_side_for_text_only() {
    let range = NextTokenRange::text_only(50_365);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_text_end_id(), 50_365);
    assert_eq!(range.get_timestamps_first_id(), 0);
    assert_eq!(range.get_timestamps_end_id(), 0);
}

#[test]
fn closes_the_text_side_for_timestamps_only() {
    let range = NextTokenRange::timestamps_only(50_365, 50_416);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_text_end_id(), 0);
    assert_eq!(range.get_timestamps_first_id(), 50_365);
    assert_eq!(range.get_timestamps_end_id(), 50_416);
}

#[cfg(kani)]
mod kani_proofs {
    use tiro_dsp::whisper::decoding::next_token_range::NextTokenRange;

    #[kani::proof]
    fn new_gives_back_the_declared_ranges() {
        let text_first_id: usize = kani::any();
        let text_end_id: usize = kani::any();
        let timestamps_first_id: usize = kani::any();
        let timestamps_end_id: usize = kani::any();

        let range = NextTokenRange::new(text_first_id, text_end_id, timestamps_first_id, timestamps_end_id);

        assert_eq!(range.get_text_first_id(), text_first_id);
        assert_eq!(range.get_text_end_id(), text_end_id);
        assert_eq!(range.get_timestamps_first_id(), timestamps_first_id);
        assert_eq!(range.get_timestamps_end_id(), timestamps_end_id);
    }

    #[kani::proof]
    fn allow_all_and_text_only_close_the_timestamps() {
        let nb_tokens: usize = kani::any();

        let allow_all = NextTokenRange::allow_all(nb_tokens);
        assert_eq!(allow_all.get_text_first_id(), 0);
        assert_eq!(allow_all.get_text_end_id(), nb_tokens);
        assert_eq!(allow_all.get_timestamps_first_id(), 0);
        assert_eq!(allow_all.get_timestamps_end_id(), 0);

        let text_only = NextTokenRange::text_only(nb_tokens);
        assert_eq!(text_only.get_text_first_id(), 0);
        assert_eq!(text_only.get_text_end_id(), nb_tokens);
        assert_eq!(text_only.get_timestamps_first_id(), 0);
        assert_eq!(text_only.get_timestamps_end_id(), 0);
    }

    #[kani::proof]
    fn timestamps_only_closes_the_text_side() {
        let timestamps_first_id: usize = kani::any();
        let timestamps_end_id: usize = kani::any();

        let range = NextTokenRange::timestamps_only(timestamps_first_id, timestamps_end_id);

        assert_eq!(range.get_text_first_id(), 0);
        assert_eq!(range.get_text_end_id(), 0);
        assert_eq!(range.get_timestamps_first_id(), timestamps_first_id);
        assert_eq!(range.get_timestamps_end_id(), timestamps_end_id);
    }
}
