use std::fs;

use tiro_dsp::whisper::{GrammarState, TokenRule};

/// One recorded score vector with the token and the exact confidence the
/// reference processors produced on it (same format as the archived
/// next-token-picker parity vectors).
pub struct NextTokenVectorCase {
    pub name: String,
    pub rule: TokenRule,
    pub grammar_state: GrammarState,
    pub nb_scores: usize,
    pub sparse_scores: Vec<(usize, f32)>,
    pub expected_token_id: i64,
    pub expected_log_probability: f64,
}

impl NextTokenVectorCase {
    pub fn build_scores_f32_le(&self) -> Vec<u8> {
        let mut scores = vec![0.0_f32; self.nb_scores];
        for (token_id, value) in &self.sparse_scores {
            scores[*token_id] = *value;
        }
        let mut bytes = Vec::with_capacity(scores.len() * 4);
        for score in scores {
            bytes.extend_from_slice(&score.to_le_bytes());
        }

        bytes
    }
}

/// Reads the versioned next-token parity vectors.
pub struct NextTokenVectorFixture;

impl NextTokenVectorFixture {
    pub fn read_all(relative_path: &str) -> Vec<NextTokenVectorCase> {
        let path = super::TestFixture::get_path_of(relative_path);
        let content = fs::read_to_string(&path).expect("vector file readable");
        let mut cases: Vec<NextTokenVectorCase> = Vec::new();
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            let tokens: Vec<&str> = trimmed.split_whitespace().collect();
            match tokens[0] {
                "case" => cases.push(Self::empty_case(tokens[1])),
                "settings" => Self::apply_settings(cases.last_mut().expect("settings after a case"), &tokens),
                "vocab" => cases.last_mut().expect("vocab after a case").nb_scores = tokens[1].parse().expect("vocab"),
                "grammar" => Self::apply_grammar(cases.last_mut().expect("grammar after a case"), &tokens),
                "mode" => {
                    let current = cases.last_mut().expect("mode after a case");
                    current.grammar_state.has_timestamps = tokens[1] == "timestamps";
                }
                "scores" => {
                    let current = cases.last_mut().expect("scores after a case");
                    current.sparse_scores.push((
                        tokens[1].parse().expect("token id"),
                        tokens[2].parse().expect("score value"),
                    ));
                }
                "expect" => Self::apply_expect(cases.last_mut().expect("expect after a case"), &tokens),
                other => panic!("unknown vector directive: {other}"),
            }
        }

        cases
    }

    fn empty_case(name: &str) -> NextTokenVectorCase {
        NextTokenVectorCase {
            name: name.to_string(),
            rule: TokenRule {
                eos_id: 0,
                no_timestamps_id: 0,
                timestamp_begin_id: 0,
                max_initial_timestamp_index: 0,
                suppress_tokens: Vec::new(),
                begin_suppress_tokens: Vec::new(),
            },
            grammar_state: GrammarState {
                last_is_timestamp: false,
                penultimate_is_timestamp: false,
                last_timestamp_id: -1,
                is_first_generated_step: false,
                has_timestamps: true,
            },
            nb_scores: 0,
            sparse_scores: Vec::new(),
            expected_token_id: -1,
            expected_log_probability: 0.0,
        }
    }

    fn apply_settings(current: &mut NextTokenVectorCase, tokens: &[&str]) {
        for token in &tokens[1..] {
            let (key, value) = token.split_once('=').expect("key=value");
            match key {
                "eos" => current.rule.eos_id = value.parse().expect("eos"),
                "notimestamps" => current.rule.no_timestamps_id = value.parse().expect("notimestamps"),
                "tsbegin" => current.rule.timestamp_begin_id = value.parse().expect("tsbegin"),
                "max_initial" => current.rule.max_initial_timestamp_index = value.parse().expect("max_initial"),
                "suppress" => current.rule.suppress_tokens = Self::parse_list(value),
                "begin_suppress" => current.rule.begin_suppress_tokens = Self::parse_list(value),
                other => panic!("unknown setting: {other}"),
            }
        }
    }

    fn apply_grammar(current: &mut NextTokenVectorCase, tokens: &[&str]) {
        for token in &tokens[1..] {
            let (key, value) = token.split_once('=').expect("key=value");
            match key {
                "last_ts" => current.grammar_state.last_is_timestamp = value == "1",
                "penult_ts" => current.grammar_state.penultimate_is_timestamp = value == "1",
                "last_ts_id" => current.grammar_state.last_timestamp_id = value.parse().expect("last_ts_id"),
                "first" => current.grammar_state.is_first_generated_step = value == "1",
                other => panic!("unknown grammar field: {other}"),
            }
        }
    }

    fn apply_expect(current: &mut NextTokenVectorCase, tokens: &[&str]) {
        for token in &tokens[1..] {
            let (key, value) = token.split_once('=').expect("key=value");
            match key {
                "token" => current.expected_token_id = value.parse().expect("token"),
                "confidence" => current.expected_log_probability = value.parse().expect("confidence"),
                other => panic!("unknown expect field: {other}"),
            }
        }
    }

    fn parse_list(value: &str) -> Vec<i64> {
        if value.is_empty() {
            return Vec::new();
        }

        value.split(',').map(|item| item.parse().expect("list item")).collect()
    }
}
