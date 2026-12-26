use tiro_dsp::parakeet::AsrTimedText;

#[test]
fn exposes_the_timed_text_and_its_bounds() {
    let timed_text = AsrTimedText {
        text: "Grosse".to_string(),
        start_ms: 240,
        end_ms: 320,
    };

    assert_eq!(timed_text.text, "Grosse");
    assert_eq!(timed_text.start_ms, 240);
    assert_eq!(timed_text.end_ms, 320);
}
