use crate::tiro_dsp_exception::TiroDspException;

use super::best_text_token::BestTextToken;
use super::best_timestamp_token::BestTimestampToken;
use super::chosen_token::ChosenToken;

/// What one decode step read from the scores: the best text token and the best
/// timestamp token. The winner between the two sides and the confidence of
/// that pick are decided here.
pub struct DecodeStepReading {
    best_text_token: BestTextToken,
    best_timestamp_token: BestTimestampToken,
}

impl DecodeStepReading {
    pub fn new(best_text_token: BestTextToken, best_timestamp_token: BestTimestampToken) -> Self {
        Self {
            best_text_token,
            best_timestamp_token,
        }
    }

    pub fn pick_chosen_token(&self) -> Result<ChosenToken, TiroDspException> {
        let timestamps_win_on_total = self.is_timestamp_dominant();
        let chosen_token_id = self.get_chosen_token_id(timestamps_win_on_total);
        if chosen_token_id < 0 {
            return Err(TiroDspException::InvalidInput {
                detail: "Whisper decode step found no allowed token: the rules forbid the whole vocabulary"
                    .to_string(),
            });
        }
        let log_probability = self.get_log_share_of_pick(timestamps_win_on_total);

        Ok(ChosenToken {
            token_id: chosen_token_id,
            log_probability,
        })
    }

    fn get_chosen_token_id(&self, timestamps_win_on_total: bool) -> i64 {
        if self.is_timestamp_winner(timestamps_win_on_total) {
            self.best_timestamp_token.get_best_timestamp_token_id()
        } else {
            self.best_text_token.get_best_text_token_id()
        }
    }

    fn get_chosen_token_score(&self, timestamps_win_on_total: bool) -> f64 {
        if self.is_timestamp_winner(timestamps_win_on_total) {
            self.best_timestamp_token.get_best_timestamp_token_score()
        } else {
            self.best_text_token.get_best_text_token_score()
        }
    }

    fn get_log_share_of_pick(&self, timestamps_win_on_total: bool) -> f64 {
        let chosen_score = self.get_chosen_token_score(timestamps_win_on_total);
        let mut weight_sum = 0.0;
        if !timestamps_win_on_total {
            weight_sum += (self.best_text_token.get_text_log_sum_exp() - chosen_score).exp();
        }
        weight_sum += (self.best_timestamp_token.get_combined_timestamp_score() - chosen_score).exp();

        -weight_sum.ln()
    }

    fn is_timestamp_dominant(&self) -> bool {
        self.best_timestamp_token.get_combined_timestamp_score() > self.best_text_token.get_best_raw_text_score()
    }

    fn is_timestamp_winner(&self, timestamps_win_on_total: bool) -> bool {
        let best_timestamp_score = self.best_timestamp_token.get_best_timestamp_token_score();
        let best_text_score = self.best_text_token.get_best_text_token_score();

        timestamps_win_on_total || best_timestamp_score > best_text_score
    }
}
