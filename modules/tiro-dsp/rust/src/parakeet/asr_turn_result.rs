use super::asr_timed_text::AsrTimedText;

/// The aligned word timings and the turns they assemble into.
#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct AsrTurnResult {
    pub words: Vec<AsrTimedText>,
    pub turns: Vec<AsrTimedText>,
}
