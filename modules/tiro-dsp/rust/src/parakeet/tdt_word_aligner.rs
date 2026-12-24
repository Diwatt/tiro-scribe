use crate::tiro_dsp_exception::TiroDspException;

use super::asr_timed_text::AsrTimedText;

/// Places the decoded SentencePiece pieces on the TDT 80 ms frame grid: a
/// `▁` piece opens a word, the others extend it, and each word ends at its
/// own last frame, bounded by the next word start.
pub struct TdtWordAligner;

impl TdtWordAligner {
    pub const FRAME_MS: u32 = 80;
    pub const MAX_FRAME_INDEX: i64 = (u32::MAX / Self::FRAME_MS) as i64 - 1;
    pub const WORD_START_MARKER: char = '▁';

    pub fn new() -> Self {
        Self
    }

    pub fn align(
        &self,
        token_pieces: &[String],
        frame_indexes: &[i64],
    ) -> Result<Vec<AsrTimedText>, TiroDspException> {
        Self::validate(token_pieces, frame_indexes)?;
        let mut words = Self::collect_words(token_pieces, frame_indexes);
        Self::bound_word_ends(&mut words);

        Ok(words)
    }

    fn validate(token_pieces: &[String], frame_indexes: &[i64]) -> Result<(), TiroDspException> {
        if token_pieces.len() != frame_indexes.len() {
            return Err(Self::invalid_input(
                "tokenPieces and frameIndexes must have the same length",
            ));
        }
        Self::validate_frame_range(frame_indexes)?;
        Self::validate_frame_order(frame_indexes)
    }

    fn validate_frame_range(frame_indexes: &[i64]) -> Result<(), TiroDspException> {
        for frame_index in frame_indexes {
            if *frame_index < 0 {
                return Err(Self::invalid_input("frameIndexes must not be negative"));
            }
            if *frame_index > Self::MAX_FRAME_INDEX {
                return Err(Self::invalid_input("frameIndexes are too large for the 80 ms grid"));
            }
        }

        Ok(())
    }

    fn validate_frame_order(frame_indexes: &[i64]) -> Result<(), TiroDspException> {
        for pair in frame_indexes.windows(2) {
            if pair[1] < pair[0] {
                return Err(Self::invalid_input("frameIndexes must not decrease"));
            }
        }

        Ok(())
    }

    fn invalid_input(detail: &str) -> TiroDspException {
        TiroDspException::InvalidInput {
            detail: detail.to_string(),
        }
    }

    fn collect_words(token_pieces: &[String], frame_indexes: &[i64]) -> Vec<AsrTimedText> {
        let mut words: Vec<AsrTimedText> = Vec::new();
        let mut open_word: Option<AsrTimedText> = None;
        for (piece, frame_index) in token_pieces.iter().zip(frame_indexes) {
            if piece.starts_with(Self::WORD_START_MARKER) || open_word.is_none() {
                Self::flush_word(&mut words, &mut open_word);
                open_word = Some(Self::start_word(piece, *frame_index));
                continue;
            }
            if let Some(word) = open_word.as_mut() {
                Self::append_piece(word, piece, *frame_index);
            }
        }
        Self::flush_word(&mut words, &mut open_word);

        words
    }

    fn start_word(piece: &str, frame_index: i64) -> AsrTimedText {
        AsrTimedText {
            text: piece.strip_prefix(Self::WORD_START_MARKER).unwrap_or(piece).to_string(),
            start_ms: Self::frame_to_ms(frame_index),
            end_ms: Self::frame_to_ms(frame_index + 1),
        }
    }

    fn append_piece(word: &mut AsrTimedText, piece: &str, frame_index: i64) {
        word.text.push_str(piece);
        word.end_ms = Self::frame_to_ms(frame_index + 1);
    }

    fn flush_word(words: &mut Vec<AsrTimedText>, open_word: &mut Option<AsrTimedText>) {
        if let Some(word) = open_word.take() {
            if !word.text.is_empty() {
                words.push(word);
            }
        }
    }

    fn frame_to_ms(frame_index: i64) -> u32 {
        frame_index as u32 * Self::FRAME_MS
    }

    fn bound_word_ends(words: &mut [AsrTimedText]) {
        for index in 0..words.len() {
            let next_start_ms = words.get(index + 1).map(|word| word.start_ms);
            if let Some(next_start_ms) = next_start_ms {
                if words[index].end_ms > next_start_ms {
                    words[index].end_ms = next_start_ms;
                }
            }
        }
    }
}
