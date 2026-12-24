use tiro_dsp::parakeet::asr_turn_splitter::AsrTurnSplitter;
use tiro_dsp::parakeet::AsrTimedText;

fn word(text: &str, start_ms: u32, end_ms: u32) -> AsrTimedText {
    AsrTimedText {
        text: text.to_string(),
        start_ms,
        end_ms,
    }
}

#[test]
fn returns_no_turn_without_words() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[]);

    assert!(turns.is_empty());
}

#[test]
fn opens_a_turn_on_the_first_word() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Grosse", 0, 400)]);

    assert_eq!(
        turns,
        vec![AsrTimedText {
            text: "Grosse".to_string(),
            start_ms: 0,
            end_ms: 400,
        }]
    );
}

#[test]
fn extends_the_turn_when_no_pause_and_no_sentence_end() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Grosse", 0, 400), word("dépression", 480, 800)]);

    assert_eq!(
        turns,
        vec![AsrTimedText {
            text: "Grosse dépression".to_string(),
            start_ms: 0,
            end_ms: 800,
        }]
    );
}

#[test]
fn splits_a_turn_on_a_five_hundred_millisecond_pause() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Grosse", 0, 400), word("dépression", 900, 1200)]);

    assert_eq!(
        turns,
        vec![
            AsrTimedText {
                text: "Grosse".to_string(),
                start_ms: 0,
                end_ms: 400,
            },
            AsrTimedText {
                text: "dépression".to_string(),
                start_ms: 900,
                end_ms: 1200,
            },
        ]
    );
}

#[test]
fn keeps_one_turn_below_the_pause_threshold() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Grosse", 0, 400), word("dépression", 899, 1200)]);

    assert_eq!(turns.len(), 1);
}

#[test]
fn splits_after_a_period() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Grosse.", 0, 400), word("Vraiment", 480, 800)]);

    assert_eq!(turns.len(), 2);
    assert_eq!(turns[1].text, "Vraiment");
}

#[test]
fn splits_after_a_question_mark_with_trailing_space() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Vraiment ? ", 0, 400), word("Oui", 480, 800)]);

    assert_eq!(turns.len(), 2);
}

#[test]
fn splits_after_an_exclamation_mark() {
    let splitter = AsrTurnSplitter::new();

    let turns = splitter.split(&[word("Non!", 0, 400), word("Oui", 480, 800)]);

    assert_eq!(turns.len(), 2);
}
