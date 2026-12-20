use tiro_dsp::whisper::decoding::TokenRule;
use tiro_dsp::whisper::whisper_model_setting::WhisperModelSetting;
use tiro_dsp::TiroDspException;

fn valid_rule() -> TokenRule {
    TokenRule {
        eos_id: 50257,
        no_timestamps_id: 50364,
        timestamp_begin_id: 50365,
        max_initial_timestamp_index: 50,
        suppress_tokens: vec![1, 2, 50258],
        begin_suppress_tokens: vec![220, 50257],
    }
}

#[test]
fn exposes_the_validated_setting() {
    let setting = WhisperModelSetting::from_rule(&valid_rule()).expect("valid rule");

    assert_eq!(setting.get_eos_id(), 50257);
    assert_eq!(setting.get_no_timestamps_id(), 50364);
    assert_eq!(setting.get_timestamp_begin_id(), 50365);
    assert_eq!(setting.get_max_initial_timestamp_index(), 50);
    assert_eq!(setting.get_suppress_tokens(), &[1, 2, 50258]);
    assert_eq!(setting.get_begin_suppress_tokens(), &[220, 50257]);
}

#[test]
fn rejects_an_eos_token_in_the_timestamp_region() {
    let mut rule = valid_rule();
    rule.eos_id = 50365;

    let error = WhisperModelSetting::from_rule(&rule).err().expect("eos rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(
        error.to_string(),
        "Whisper settings put token 50365 in the timestamp region (first timestamp id 50365)"
    );
}

#[test]
fn rejects_a_no_timestamps_marker_in_the_timestamp_region() {
    let mut rule = valid_rule();
    rule.no_timestamps_id = 50366;

    let error = WhisperModelSetting::from_rule(&rule).err().expect("marker rejected");

    assert_eq!(
        error.to_string(),
        "Whisper settings put token 50366 in the timestamp region (first timestamp id 50365)"
    );
}

#[test]
fn rejects_a_suppressed_token_in_the_timestamp_region() {
    let mut rule = valid_rule();
    rule.suppress_tokens = vec![1, 50370];

    let error = WhisperModelSetting::from_rule(&rule).err().expect("suppressed rejected");

    assert_eq!(
        error.to_string(),
        "Whisper settings put token 50370 in the timestamp region (first timestamp id 50365)"
    );
}

#[test]
fn rejects_a_begin_suppressed_token_in_the_timestamp_region() {
    let mut rule = valid_rule();
    rule.begin_suppress_tokens = vec![220, 50371];

    let error = WhisperModelSetting::from_rule(&rule).err().expect("begin suppressed rejected");

    assert_eq!(
        error.to_string(),
        "Whisper settings put token 50371 in the timestamp region (first timestamp id 50365)"
    );
}

#[test]
fn rejects_a_negative_token_id() {
    let mut rule = valid_rule();
    rule.eos_id = -1;

    let error = WhisperModelSetting::from_rule(&rule).err().expect("negative rejected");

    assert_eq!(error.to_string(), "eosId must be a non-negative token id");
}

#[test]
fn rejects_a_negative_suppressed_token_id() {
    let mut rule = valid_rule();
    rule.suppress_tokens = vec![1, -4];

    let error = WhisperModelSetting::from_rule(&rule).err().expect("negative rejected");

    assert_eq!(error.to_string(), "suppressTokens must be a non-negative token id");
}
