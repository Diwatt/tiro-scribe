use tiro_dsp::whisper::decoding::best_text_token::BestTextToken;

#[test]
fn exposes_the_text_scan_summary() {
    let best_text_token = BestTextToken::new(4.0, 400, 3.5, 2.25);

    assert_eq!(best_text_token.get_best_raw_text_score(), 4.0);
    assert_eq!(best_text_token.get_best_text_token_id(), 400);
    assert_eq!(best_text_token.get_best_text_token_score(), 3.5);
    assert_eq!(best_text_token.get_text_log_sum_exp(), 2.25);
}
