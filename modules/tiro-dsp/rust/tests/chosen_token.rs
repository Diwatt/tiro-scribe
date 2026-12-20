use tiro_dsp::whisper::ChosenToken;

#[test]
fn exposes_the_chosen_token_fields() {
    let pick = ChosenToken {
        token_id: 400,
        log_probability: -0.5,
    };

    assert_eq!(pick.token_id, 400);
    assert_eq!(pick.log_probability, -0.5);
}
