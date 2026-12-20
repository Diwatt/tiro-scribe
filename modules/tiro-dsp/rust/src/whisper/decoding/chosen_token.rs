/// The token the rules allow and the log-probability the model measured for it.
#[derive(Debug, Clone, uniffi::Record)]
pub struct ChosenToken {
    pub token_id: i64,
    pub log_probability: f64,
}
