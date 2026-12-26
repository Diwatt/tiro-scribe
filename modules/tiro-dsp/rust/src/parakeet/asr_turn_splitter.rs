use super::asr_timed_text::AsrTimedText;

/// Groups consecutive words into turns: a 500 ms pause or a sentence-ending
/// word opens a turn, otherwise the word extends the current turn.
pub struct AsrTurnSplitter;

impl AsrTurnSplitter {
    pub const PAUSE_SPLIT_MS: u32 = 500;
    pub const SENTENCE_TERMINATORS: &'static str = ".?!";

    pub fn new() -> Self {
        Self
    }

    pub fn split(&self, words: &[AsrTimedText]) -> Vec<AsrTimedText> {
        let mut turns: Vec<AsrTimedText> = Vec::new();
        let mut previous: Option<&AsrTimedText> = None;
        for word in words {
            if Self::opens_turn(word, previous) {
                turns.push(Self::start_turn(word));
            } else {
                Self::extend_turn(&mut turns, word);
            }
            previous = Some(word);
        }

        turns
    }

    fn opens_turn(word: &AsrTimedText, previous: Option<&AsrTimedText>) -> bool {
        match previous {
            Some(previous) => Self::has_pause_before(word, previous) || Self::ends_sentence(previous),
            None => true,
        }
    }

    fn start_turn(word: &AsrTimedText) -> AsrTimedText {
        AsrTimedText {
            text: word.text.clone(),
            start_ms: word.start_ms,
            end_ms: word.end_ms,
        }
    }

    fn extend_turn(turns: &mut [AsrTimedText], word: &AsrTimedText) {
        if let Some(turn) = turns.last_mut() {
            turn.text.push(' ');
            turn.text.push_str(&word.text);
            turn.end_ms = word.end_ms;
        }
    }

    fn ends_sentence(word: &AsrTimedText) -> bool {
        word.text
            .trim_end()
            .chars()
            .last()
            .is_some_and(|last| Self::SENTENCE_TERMINATORS.contains(last))
    }

    fn has_pause_before(word: &AsrTimedText, previous: &AsrTimedText) -> bool {
        word.start_ms.saturating_sub(previous.end_ms) >= Self::PAUSE_SPLIT_MS
    }
}
