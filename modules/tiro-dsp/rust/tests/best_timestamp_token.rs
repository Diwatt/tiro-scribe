use tiro_dsp::whisper::decoding::best_timestamp_token::BestTimestampToken;

#[test]
fn exposes_the_timestamp_scan_summary() {
    let best_timestamp_token = BestTimestampToken::new(50_390, 2.5, 7.75);

    assert_eq!(best_timestamp_token.get_best_timestamp_token_id(), 50_390);
    assert_eq!(best_timestamp_token.get_best_timestamp_token_score(), 2.5);
    assert_eq!(best_timestamp_token.get_combined_timestamp_score(), 7.75);
}
