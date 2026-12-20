use tiro_dsp::whisper::decoding::timestamp_grammar::TimestampGrammar;
use tiro_dsp::whisper::whisper_model_setting::WhisperModelSetting;
use tiro_dsp::whisper::{GrammarState, TokenRule};

const NB_TOKENS: usize = 51_866;

fn grammar() -> TimestampGrammar {
    let setting = WhisperModelSetting::from_rule(&TokenRule {
        eos_id: 50257,
        no_timestamps_id: 50364,
        timestamp_begin_id: 50365,
        max_initial_timestamp_index: 50,
        suppress_tokens: Vec::new(),
        begin_suppress_tokens: Vec::new(),
    })
    .expect("valid setting");

    TimestampGrammar::new(&setting)
}

fn state(last_is_timestamp: bool, penultimate_is_timestamp: bool, last_timestamp_id: i64, first: bool) -> GrammarState {
    GrammarState {
        last_is_timestamp,
        penultimate_is_timestamp,
        last_timestamp_id,
        is_first_generated_step: first,
        has_timestamps: true,
    }
}

#[test]
fn restricts_the_first_generated_step_to_the_initial_timestamps() {
    let range = grammar().get_allowed_range(&state(false, true, -1, true), NB_TOKENS);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_text_end_id(), 0);
    assert_eq!(range.get_timestamps_first_id(), 50365);
    assert_eq!(range.get_timestamps_end_id(), 50416);
}

#[test]
fn clamps_the_initial_timestamps_to_the_vocabulary() {
    let range = grammar().get_allowed_range(&state(false, true, -1, true), 50_370);

    assert_eq!(range.get_timestamps_end_id(), 50_370);
}

#[test]
fn forces_text_after_two_timestamps_in_a_row() {
    let range = grammar().get_allowed_range(&state(true, true, 50_390, false), NB_TOKENS);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_text_end_id(), 50365);
    assert_eq!(range.get_timestamps_first_id(), 0);
    assert_eq!(range.get_timestamps_end_id(), 0);
}

#[test]
fn opens_only_eos_or_a_later_timestamp_after_a_closing_timestamp() {
    let range = grammar().get_allowed_range(&state(true, false, 50_390, false), NB_TOKENS);

    assert_eq!(range.get_text_first_id(), 50257);
    assert_eq!(range.get_text_end_id(), 50365);
    assert_eq!(range.get_timestamps_first_id(), 50_390);
    assert_eq!(range.get_timestamps_end_id(), NB_TOKENS);
}

#[test]
fn keeps_time_monotonic_when_the_segment_is_closed() {
    let range = grammar().get_allowed_range(&state(false, false, 50_390, false), NB_TOKENS);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_timestamps_first_id(), 50_391);
    assert_eq!(range.get_timestamps_end_id(), NB_TOKENS);
}

#[test]
fn starts_the_timestamp_range_at_the_begin_id_without_any_emitted_timestamp() {
    let range = grammar().get_allowed_range(&state(false, true, -1, false), NB_TOKENS);

    assert_eq!(range.get_text_first_id(), 0);
    assert_eq!(range.get_timestamps_first_id(), 50365);
    assert_eq!(range.get_timestamps_end_id(), NB_TOKENS);
}
