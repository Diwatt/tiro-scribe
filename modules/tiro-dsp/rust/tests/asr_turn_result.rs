use tiro_dsp::parakeet::{AsrTimedText, AsrTurnResult};

#[test]
fn holds_the_aligned_words_and_the_turns() {
    let timed_text = AsrTimedText {
        text: "Grosse".to_string(),
        start_ms: 0,
        end_ms: 80,
    };
    let result = AsrTurnResult {
        words: vec![timed_text.clone()],
        turns: vec![timed_text],
    };

    assert_eq!(result.words.len(), 1);
    assert_eq!(result.turns.len(), 1);
}
