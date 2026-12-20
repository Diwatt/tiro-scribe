use crate::whisper::whisper_model_setting::WhisperModelSetting;

use super::grammar_state::GrammarState;
use super::next_token_range::NextTokenRange;

/// The timestamp grammar of a Whisper decode: a timestamp opens a segment, the
/// next one closes it, the segment text sits between the two, and time never
/// goes back. It hands the allowed regions out as two contiguous ranges.
pub struct TimestampGrammar {
    eos_id: usize,
    timestamp_begin_id: usize,
    max_initial_timestamp_index: usize,
}

impl TimestampGrammar {
    pub fn new(model_setting: &WhisperModelSetting) -> Self {
        Self {
            eos_id: model_setting.get_eos_id(),
            timestamp_begin_id: model_setting.get_timestamp_begin_id(),
            max_initial_timestamp_index: model_setting.get_max_initial_timestamp_index(),
        }
    }

    pub fn get_allowed_range(&self, grammar_state: &GrammarState, nb_tokens: usize) -> NextTokenRange {
        if grammar_state.is_first_generated_step {
            let first_forbidden_timestamp = self
                .timestamp_begin_id
                .saturating_add(self.max_initial_timestamp_index)
                .saturating_add(1);

            return NextTokenRange::timestamps_only(self.timestamp_begin_id, first_forbidden_timestamp.min(nb_tokens));
        }
        if grammar_state.last_is_timestamp && grammar_state.penultimate_is_timestamp {
            return NextTokenRange::text_only(self.timestamp_begin_id.min(nb_tokens));
        }
        let is_segment_open = grammar_state.last_is_timestamp && !grammar_state.penultimate_is_timestamp;
        let timestamps_first_id = if grammar_state.last_timestamp_id < 0 {
            self.timestamp_begin_id
        } else {
            let last_timestamp_id = grammar_state.last_timestamp_id as usize;
            if is_segment_open {
                last_timestamp_id
            } else {
                last_timestamp_id.saturating_add(1)
            }
        };

        NextTokenRange::new(
            if is_segment_open { self.eos_id } else { 0 },
            self.timestamp_begin_id.min(nb_tokens),
            timestamps_first_id,
            nb_tokens,
        )
    }
}
