use tiro_dsp::whisper::decoding::best_text_token::BestTextToken;
use tiro_dsp::whisper::decoding::best_timestamp_token::BestTimestampToken;
use tiro_dsp::whisper::decoding::decode_step_reading::DecodeStepReading;
use tiro_dsp::TiroDspException;

#[test]
fn picks_the_best_text_token_when_text_wins() {
    let best_text_token = BestTextToken::new(4.0, 400, 3.5, 3.5 + 2.0_f64.ln());
    let best_timestamp_token = BestTimestampToken::new(-1, f64::NEG_INFINITY, f64::NEG_INFINITY);
    let reading = DecodeStepReading::new(best_text_token, best_timestamp_token);

    let chosen = reading.pick_chosen_token().expect("text pick");

    assert_eq!(chosen.token_id, 400);
    assert!((chosen.log_probability + 2.0_f64.ln()).abs() < 1e-12);
}

#[test]
fn picks_a_timestamp_when_the_timestamp_mass_dominates() {
    let best_text_token = BestTextToken::new(4.0, 400, 3.5, 3.5 + 2.0_f64.ln());
    let best_timestamp_token = BestTimestampToken::new(50_390, 3.0, 4.5);
    let reading = DecodeStepReading::new(best_text_token, best_timestamp_token);

    let chosen = reading.pick_chosen_token().expect("timestamp pick");

    assert_eq!(chosen.token_id, 50_390);
    assert!((chosen.log_probability + 1.5).abs() < 1e-12);
}

#[test]
fn picks_a_timestamp_whose_best_score_beats_the_text_best() {
    let best_text_token = BestTextToken::new(3.0, 400, 1.0, 1.0);
    let best_timestamp_token = BestTimestampToken::new(50_390, 2.0, 2.5);
    let reading = DecodeStepReading::new(best_text_token, best_timestamp_token);

    let chosen = reading.pick_chosen_token().expect("timestamp pick");

    assert_eq!(chosen.token_id, 50_390);
    let expected_share = (-1.0_f64).exp() + 0.5_f64.exp();
    assert!((chosen.log_probability + expected_share.ln()).abs() < 1e-12);
}

#[test]
fn rejects_a_step_where_no_token_is_allowed() {
    let best_text_token = BestTextToken::new(f64::NEG_INFINITY, -1, f64::NEG_INFINITY, f64::NEG_INFINITY);
    let best_timestamp_token = BestTimestampToken::new(-1, f64::NEG_INFINITY, f64::NEG_INFINITY);
    let reading = DecodeStepReading::new(best_text_token, best_timestamp_token);

    let error = reading.pick_chosen_token().err().expect("no allowed token");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(
        error.to_string(),
        "Whisper decode step found no allowed token: the rules forbid the whole vocabulary"
    );
}
