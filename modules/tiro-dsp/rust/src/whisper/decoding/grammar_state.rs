/// The five scalars describing where a Whisper decode stands for the next-token
/// rules: with fewer than two generated tokens the penultimate one counts as a
/// timestamp, so a single leading timestamp is a CLOSED segment and text follows.
#[derive(Debug, Clone, Copy, uniffi::Record)]
pub struct GrammarState {
    pub last_is_timestamp: bool,
    pub penultimate_is_timestamp: bool,
    pub last_timestamp_id: i64,
    pub is_first_generated_step: bool,
    pub has_timestamps: bool,
}
