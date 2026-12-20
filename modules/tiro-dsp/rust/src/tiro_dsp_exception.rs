/// Error raised at the UniFFI boundary when a measure receives malformed input.
#[derive(Debug, uniffi::Error)]
pub enum TiroDspException {
    InvalidInput { detail: String },
}

impl std::fmt::Display for TiroDspException {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            TiroDspException::InvalidInput { detail } => write!(formatter, "{detail}"),
        }
    }
}

impl std::error::Error for TiroDspException {}
