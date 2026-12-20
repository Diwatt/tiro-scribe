/// Raw Whisper token-rule configuration handed across the UniFFI boundary.
/// Token ids come from the model's own generation_config.json and added_tokens.json.
#[derive(Debug, Clone, uniffi::Record)]
pub struct TokenRule {
    pub eos_id: i64,
    pub no_timestamps_id: i64,
    pub timestamp_begin_id: i64,
    pub max_initial_timestamp_index: i64,
    pub suppress_tokens: Vec<i64>,
    pub begin_suppress_tokens: Vec<i64>,
}
