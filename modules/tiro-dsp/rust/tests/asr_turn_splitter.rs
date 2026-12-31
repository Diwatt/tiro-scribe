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

#[cfg(kani)]
mod kani_proofs {
    use tiro_dsp::parakeet::asr_turn_splitter::AsrTurnSplitter;
    use tiro_dsp::parakeet::AsrTimedText;

    /// Proof scope: word counts 0 to 3. At one word the text is symbolic over
    /// PROOF_TEXTS. From two words the text is concrete: a symbolic String makes
    /// CBMC time out (even over a small ASCII list), so each list below picks
    /// texts that hit the pause split, the sentence split and the extend path,
    /// with start_ms and end_ms symbolic. Every other text and longer input
    /// stays with the classic tests above.
    const PROOF_TEXTS: [&str; 5] = ["", "a", "a.", "a ", "é?"];

    fn any_proof_word() -> AsrTimedText {
        let text: usize = kani::any();
        kani::assume(text < PROOF_TEXTS.len());

        AsrTimedText {
            text: PROOF_TEXTS[text].to_string(),
            start_ms: kani::any(),
            end_ms: kani::any(),
        }
    }

    fn proof_word(text: &str, start_ms: u32, end_ms: u32) -> AsrTimedText {
        AsrTimedText {
            text: text.to_string(),
            start_ms,
            end_ms,
        }
    }

    #[kani::proof]
    fn split_never_panics_on_0_words() {
        let turns = AsrTurnSplitter::new().split(&[]);

        assert!(turns.is_empty());
    }

    #[kani::proof]
    #[kani::unwind(6)]
    fn split_never_panics_on_1_word() {
        let turns = AsrTurnSplitter::new().split(&[any_proof_word()]);

        assert_eq!(turns.len(), 1);
    }

    #[kani::proof]
    #[kani::unwind(8)]
    fn split_never_panics_on_2_words() {
        // A multi-byte sentence terminator first: trim_end then chars().last()
        // decode it, and the split opens a fresh turn.
        let words = [
            proof_word("é?", kani::any(), kani::any()),
            proof_word("a", kani::any(), kani::any()),
        ];
        let turns = AsrTurnSplitter::new().split(&words);

        assert!(turns.len() >= 1 && turns.len() <= 2);
    }

    #[kani::proof]
    #[kani::unwind(10)]
    fn split_never_panics_on_3_words() {
        // The trailing-space text trims to a plain letter, so the second word
        // extends the turn or opens one depending on the pause; the dotted
        // second word then opens a fresh turn on the third.
        let words = [
            proof_word("a ", kani::any(), kani::any()),
            proof_word("a.", kani::any(), kani::any()),
            proof_word("a", kani::any(), kani::any()),
        ];
        let turns = AsrTurnSplitter::new().split(&words);

        assert!(turns.len() >= 1 && turns.len() <= 3);
    }
}
