use crate::tiro_dsp_exception::TiroDspException;
use crate::whisper::whisper_model_setting::WhisperModelSetting;

use super::best_text_token::BestTextToken;
use super::best_timestamp_token::BestTimestampToken;
use super::chosen_token::ChosenToken;
use super::decode_step_reading::DecodeStepReading;
use super::grammar_state::GrammarState;
use super::next_token_range::NextTokenRange;
use super::next_token_score_vector::NextTokenScoreVector;
use super::score_mass_accumulator::ScoreMassAccumulator;
use super::suppressed_token_lookup::SuppressedTokenLookup;
use super::timestamp_grammar::TimestampGrammar;
use super::token_rule::TokenRule;

/// Decides in ONE scan over the model scores which token comes next and how
/// sure the model is: grammar range first, mass gate on the raw scores,
/// suppression on the pick only, confidence around the winner.
pub struct NextTokenPicker {
    model_setting: WhisperModelSetting,
    timestamp_grammar: TimestampGrammar,
}

impl NextTokenPicker {
    pub fn from_rule(rule: &TokenRule) -> Result<Self, TiroDspException> {
        let model_setting = WhisperModelSetting::from_rule(rule)?;
        let timestamp_grammar = TimestampGrammar::new(&model_setting);

        Ok(Self {
            model_setting,
            timestamp_grammar,
        })
    }

    pub fn pick(
        &self,
        scores: &NextTokenScoreVector,
        grammar_state: &GrammarState,
    ) -> Result<ChosenToken, TiroDspException> {
        let step_reading = self.read_decode_step(scores, grammar_state)?;

        step_reading.pick_chosen_token()
    }

    fn get_allowed_range_of(&self, grammar_state: &GrammarState, nb_tokens: usize) -> NextTokenRange {
        if grammar_state.has_timestamps {
            return self.timestamp_grammar.get_allowed_range(grammar_state, nb_tokens);
        }

        NextTokenRange::allow_all(nb_tokens)
    }

    fn read_decode_step(
        &self,
        scores: &NextTokenScoreVector,
        grammar_state: &GrammarState,
    ) -> Result<DecodeStepReading, TiroDspException> {
        let nb_tokens = scores.get_nb_tokens();
        let allowed_range = self.get_allowed_range_of(grammar_state, nb_tokens);
        let suppressed_tokens = SuppressedTokenLookup::from_setting(&self.model_setting, nb_tokens)?;
        let best_text_token = self.read_text_range(scores, &allowed_range, grammar_state, &suppressed_tokens);
        let best_timestamp_token = self.read_timestamp_range(scores, &allowed_range);

        Ok(DecodeStepReading::new(best_text_token, best_timestamp_token))
    }

    fn read_text_range(
        &self,
        scores: &NextTokenScoreVector,
        allowed_range: &NextTokenRange,
        grammar_state: &GrammarState,
        suppressed_tokens: &SuppressedTokenLookup,
    ) -> BestTextToken {
        let text_first_id = allowed_range.get_text_first_id();
        let text_end_id = allowed_range.get_text_end_id();
        let mut best_raw_text_score = f32::NEG_INFINITY;
        let mut best_text_token_id: i64 = -1;
        let mut best_text_token_score = f32::NEG_INFINITY;
        let mut text_mass = ScoreMassAccumulator::new();
        for (token_id, score) in (text_first_id..text_end_id).zip(scores.get_scores_of(text_first_id, text_end_id)) {
            if grammar_state.has_timestamps && token_id == self.model_setting.get_no_timestamps_id() {
                continue;
            }
            if score > best_raw_text_score {
                best_raw_text_score = score;
            }
            if suppressed_tokens.is_suppressed(token_id, grammar_state.is_first_generated_step) {
                continue;
            }
            if score > best_text_token_score {
                best_text_token_score = score;
                best_text_token_id = token_id as i64;
            }
            text_mass.add(f64::from(score));
        }

        BestTextToken::new(
            f64::from(best_raw_text_score),
            best_text_token_id,
            f64::from(best_text_token_score),
            text_mass.get_log_sum_exp(),
        )
    }

    fn read_timestamp_range(
        &self,
        scores: &NextTokenScoreVector,
        allowed_range: &NextTokenRange,
    ) -> BestTimestampToken {
        let timestamps_first_id = allowed_range.get_timestamps_first_id();
        let timestamps_end_id = allowed_range.get_timestamps_end_id();
        let mut best_timestamp_token_id: i64 = -1;
        let mut best_timestamp_token_score = f32::NEG_INFINITY;
        let mut timestamp_mass = ScoreMassAccumulator::new();
        for (token_id, score) in
            (timestamps_first_id..timestamps_end_id).zip(scores.get_scores_of(timestamps_first_id, timestamps_end_id))
        {
            if score > best_timestamp_token_score {
                best_timestamp_token_score = score;
                best_timestamp_token_id = token_id as i64;
            }
            timestamp_mass.add(f64::from(score));
        }

        BestTimestampToken::new(
            best_timestamp_token_id,
            f64::from(best_timestamp_token_score),
            timestamp_mass.get_log_sum_exp(),
        )
    }
}
