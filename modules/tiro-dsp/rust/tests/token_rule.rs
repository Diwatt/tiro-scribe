use tiro_dsp::whisper::TokenRule;

#[test]
fn exposes_the_token_rule_fields() {
    let rule = TokenRule {
        eos_id: 50_257,
        no_timestamps_id: 50_364,
        timestamp_begin_id: 50_365,
        max_initial_timestamp_index: 50,
        suppress_tokens: vec![1, 2],
        begin_suppress_tokens: vec![220],
    };

    assert_eq!(rule.eos_id, 50_257);
    assert_eq!(rule.no_timestamps_id, 50_364);
    assert_eq!(rule.timestamp_begin_id, 50_365);
    assert_eq!(rule.max_initial_timestamp_index, 50);
    assert_eq!(rule.suppress_tokens, vec![1, 2]);
    assert_eq!(rule.begin_suppress_tokens, vec![220]);
}
