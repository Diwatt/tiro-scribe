use tiro_dsp::whisper::GrammarState;

#[test]
fn exposes_the_grammar_state_fields() {
    let state = GrammarState {
        last_is_timestamp: true,
        penultimate_is_timestamp: false,
        last_timestamp_id: 50_390,
        is_first_generated_step: false,
        has_timestamps: true,
    };

    assert!(state.last_is_timestamp);
    assert!(!state.penultimate_is_timestamp);
    assert_eq!(state.last_timestamp_id, 50_390);
    assert!(!state.is_first_generated_step);
    assert!(state.has_timestamps);
}
