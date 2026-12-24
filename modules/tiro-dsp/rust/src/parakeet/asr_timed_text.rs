/// One timed transcript piece placed on the TDT 80 ms frame grid: a word or a turn.
#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct AsrTimedText {
    pub text: String,
    pub start_ms: u32,
    pub end_ms: u32,
}
