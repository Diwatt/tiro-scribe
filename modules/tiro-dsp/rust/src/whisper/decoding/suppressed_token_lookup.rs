use crate::tiro_dsp_exception::TiroDspException;
use crate::whisper::whisper_model_setting::WhisperModelSetting;

use super::token_bitmask::TokenBitmask;

/// The lookup tables of tokens Whisper must never emit: the permanent suppress
/// list, plus the first-step list (a blank and EOS) folded in on the very first
/// generated step. The picker reads the table directly so excluded tokens still
/// count in the raw comparisons.
pub struct SuppressedTokenLookup {
    suppress: TokenBitmask,
    begin_suppress: TokenBitmask,
}

impl SuppressedTokenLookup {
    pub fn from_setting(model_setting: &WhisperModelSetting, nb_tokens: usize) -> Result<Self, TiroDspException> {
        Self::validate_nb_tokens(nb_tokens)?;

        Ok(Self {
            suppress: TokenBitmask::from_token_ids(model_setting.get_suppress_tokens(), nb_tokens),
            begin_suppress: TokenBitmask::from_token_ids(model_setting.get_begin_suppress_tokens(), nb_tokens),
        })
    }

    pub fn is_suppressed(&self, token_id: usize, is_first_generated_step: bool) -> bool {
        if self.suppress.is_marked(token_id) {
            return true;
        }

        is_first_generated_step && self.begin_suppress.is_marked(token_id)
    }

    fn validate_nb_tokens(nb_tokens: usize) -> Result<(), TiroDspException> {
        if nb_tokens == 0 {
            return Err(TiroDspException::InvalidInput {
                detail: "Whisper scores buffer is empty".to_string(),
            });
        }
        if nb_tokens > TokenBitmask::MAX_VOCABULARY_SIZE {
            return Err(TiroDspException::InvalidInput {
                detail: format!(
                    "Whisper vocabulary exceeds the supported {} tokens",
                    TokenBitmask::MAX_VOCABULARY_SIZE
                ),
            });
        }

        Ok(())
    }
}
