use tiro_dsp::whisper::decoding::suppressed_token_lookup::SuppressedTokenLookup;
use tiro_dsp::whisper::decoding::token_bitmask::TokenBitmask;
use tiro_dsp::whisper::whisper_model_setting::WhisperModelSetting;
use tiro_dsp::whisper::TokenRule;
use tiro_dsp::TiroDspException;

fn setting() -> WhisperModelSetting {
    WhisperModelSetting::from_rule(&TokenRule {
        eos_id: 50257,
        no_timestamps_id: 50364,
        timestamp_begin_id: 50365,
        max_initial_timestamp_index: 50,
        suppress_tokens: vec![1, 2, 50258],
        begin_suppress_tokens: vec![220, 50257],
    })
    .expect("valid setting")
}

#[test]
fn marks_the_permanent_suppressed_tokens_at_every_step() {
    let suppressed = SuppressedTokenLookup::from_setting(&setting(), 51_866).expect("lookup");

    assert!(suppressed.is_suppressed(1, false));
    assert!(suppressed.is_suppressed(2, false));
    assert!(suppressed.is_suppressed(50258, false));
    assert!(!suppressed.is_suppressed(400, false));
}

#[test]
fn marks_the_begin_suppressed_tokens_on_the_first_step_only() {
    let suppressed = SuppressedTokenLookup::from_setting(&setting(), 51_866).expect("lookup");

    assert!(suppressed.is_suppressed(220, true));
    assert!(suppressed.is_suppressed(50257, true));
    assert!(!suppressed.is_suppressed(220, false));
    assert!(!suppressed.is_suppressed(50257, false));
}

#[test]
fn ignores_ids_outside_the_vocabulary() {
    let suppressed = SuppressedTokenLookup::from_setting(&setting(), 400).expect("lookup");

    assert!(!suppressed.is_suppressed(399, false));
}

#[test]
fn rejects_an_empty_vocabulary() {
    let error = SuppressedTokenLookup::from_setting(&setting(), 0).err().expect("empty rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(error.to_string(), "Whisper scores buffer is empty");
}

#[test]
fn rejects_a_vocabulary_beyond_the_supported_size() {
    let error = SuppressedTokenLookup::from_setting(&setting(), TokenBitmask::MAX_VOCABULARY_SIZE + 1)
        .err()
        .expect("oversize rejected");

    assert_eq!(
        error.to_string(),
        "Whisper vocabulary exceeds the supported 65536 tokens"
    );
}
