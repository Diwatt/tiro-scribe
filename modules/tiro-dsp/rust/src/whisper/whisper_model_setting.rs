use crate::tiro_dsp_exception::TiroDspException;

use super::decoding::token_rule::TokenRule;

/// Validated special-token ids and decode rules of an exported Whisper model.
/// Token ids come from the model's own files: the Rust side never hard-codes one.
pub struct WhisperModelSetting {
    eos_id: usize,
    no_timestamps_id: usize,
    timestamp_begin_id: usize,
    max_initial_timestamp_index: usize,
    suppress_tokens: Vec<usize>,
    begin_suppress_tokens: Vec<usize>,
}

impl WhisperModelSetting {
    pub fn from_rule(rule: &TokenRule) -> Result<Self, TiroDspException> {
        let model_setting = Self {
            eos_id: Self::to_token_id(rule.eos_id, "eosId")?,
            no_timestamps_id: Self::to_token_id(rule.no_timestamps_id, "noTimestampsId")?,
            timestamp_begin_id: Self::to_token_id(rule.timestamp_begin_id, "timestampBeginId")?,
            max_initial_timestamp_index: Self::to_token_id(
                rule.max_initial_timestamp_index,
                "maxInitialTimestampIndex",
            )?,
            suppress_tokens: Self::to_token_id_list(&rule.suppress_tokens, "suppressTokens")?,
            begin_suppress_tokens: Self::to_token_id_list(&rule.begin_suppress_tokens, "beginSuppressTokens")?,
        };
        model_setting.validate_layout()?;

        Ok(model_setting)
    }

    pub fn get_begin_suppress_tokens(&self) -> &[usize] {
        &self.begin_suppress_tokens
    }

    pub fn get_eos_id(&self) -> usize {
        self.eos_id
    }

    pub fn get_max_initial_timestamp_index(&self) -> usize {
        self.max_initial_timestamp_index
    }

    pub fn get_no_timestamps_id(&self) -> usize {
        self.no_timestamps_id
    }

    pub fn get_suppress_tokens(&self) -> &[usize] {
        &self.suppress_tokens
    }

    pub fn get_timestamp_begin_id(&self) -> usize {
        self.timestamp_begin_id
    }

    fn validate_layout(&self) -> Result<(), TiroDspException> {
        let text_side_ids = [self.eos_id, self.no_timestamps_id]
            .into_iter()
            .chain(self.suppress_tokens.iter().copied())
            .chain(self.begin_suppress_tokens.iter().copied());
        if let Some(offender) = text_side_ids.into_iter().find(|token_id| *token_id >= self.timestamp_begin_id) {
            return Err(TiroDspException::InvalidInput {
                detail: format!(
                    "Whisper settings put token {offender} in the timestamp region (first timestamp id {})",
                    self.timestamp_begin_id
                ),
            });
        }

        Ok(())
    }

    fn to_token_id(value: i64, label: &str) -> Result<usize, TiroDspException> {
        usize::try_from(value).map_err(|_| TiroDspException::InvalidInput {
            detail: format!("{label} must be a non-negative token id"),
        })
    }

    fn to_token_id_list(values: &[i64], label: &str) -> Result<Vec<usize>, TiroDspException> {
        values
            .iter()
            .map(|value| Self::to_token_id(*value, label))
            .collect()
    }
}
