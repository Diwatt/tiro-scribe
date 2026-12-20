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
