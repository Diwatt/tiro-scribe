mod test_fixture;

use std::time::Instant;

use test_fixture::next_token_vector_fixture::{NextTokenVectorCase, NextTokenVectorFixture};
use tiro_dsp::whisper::decoding::next_token_picker::NextTokenPicker;
use tiro_dsp::whisper::decoding::next_token_score_vector::NextTokenScoreVector;
use tiro_dsp::whisper::{GrammarState, TokenRule};
use tiro_dsp::TiroDspException;

const VECTOR_PATH: &str = "tests/fixtures/next_token_picker_vectors.tkv";
const VOCABULARY_SIZE: usize = 51_866;
const TIMESTAMP_BEGIN: usize = 50_365;
const EOS_ID: usize = 50_257;
const NO_TIMESTAMPS_ID: usize = 50_364;

fn rule() -> TokenRule {
    TokenRule {
        eos_id: EOS_ID as i64,
        no_timestamps_id: NO_TIMESTAMPS_ID as i64,
        timestamp_begin_id: TIMESTAMP_BEGIN as i64,
        max_initial_timestamp_index: 50,
        suppress_tokens: vec![1, 2, 50258],
        begin_suppress_tokens: vec![220, 50_257],
    }
}

fn grammar_state(
    last_is_timestamp: bool,
    penultimate_is_timestamp: bool,
    last_timestamp_id: i64,
    is_first_generated_step: bool,
    has_timestamps: bool,
) -> GrammarState {
    GrammarState {
        last_is_timestamp,
        penultimate_is_timestamp,
        last_timestamp_id,
        is_first_generated_step,
        has_timestamps,
    }
}

fn pick_of(case: &NextTokenVectorCase) -> (i64, f64) {
    let scores_bytes = case.build_scores_f32_le();
    let scores = NextTokenScoreVector::from_little_endian(&scores_bytes, case.nb_scores).expect("valid scores");
    let picker = NextTokenPicker::from_rule(&case.rule).expect("valid rule");
    let pick = picker.pick(&scores, &case.grammar_state).expect("pick");

    (pick.token_id, pick.log_probability)
}

#[test]
fn picks_every_reference_vector_with_the_exact_confidence() {
    let cases = NextTokenVectorFixture::read_all(VECTOR_PATH);
    assert_eq!(cases.len(), 15, "the archive carries 15 parity vectors");
    let mut max_gap = 0.0_f64;
    let mut max_relative_gap = 0.0_f64;
    for case in &cases {
        let (token_id, log_probability) = pick_of(case);
        let gap = (log_probability - case.expected_log_probability).abs();
        max_gap = max_gap.max(gap);
        let magnitude = case.expected_log_probability.abs().max(1e-30);
        max_relative_gap = max_relative_gap.max(gap / magnitude);
        // The vectors print 10 significant digits and the reference f64
        // log_softmax carries its own summation error (~2.4e-12 on flat
        // 50k-token masses): the bound is the printing granularity plus that floor.
        let tolerance = 1e-11 + magnitude * 1e-9;
        assert_eq!(token_id, case.expected_token_id, "token mismatch on {}", case.name);
        assert!(
            gap <= tolerance,
            "confidence gap {gap} on {} exceeds {tolerance}: got {log_probability}, expected {}",
            case.name,
            case.expected_log_probability
        );
    }
    println!(
        "[next-token-picker] 15/15 vectors, max |delta log_probability| = {max_gap:.3e}, max relative = {max_relative_gap:.3e}"
    );
}

#[test]
fn matches_the_exact_two_pass_log_sum_exp_of_the_vectors() {
    let cases = NextTokenVectorFixture::read_all(VECTOR_PATH);
    let mut max_gap = 0.0_f64;
    for case in &cases {
        let scores_bytes = case.build_scores_f32_le();
        let scores = NextTokenScoreVector::from_little_endian(&scores_bytes, case.nb_scores).expect("valid scores");
        let picker = NextTokenPicker::from_rule(&case.rule).expect("valid rule");
        let pick = picker.pick(&scores, &case.grammar_state).expect("pick");
        let exact = exact_log_probability(&scores, case, pick.token_id);
        let gap = (pick.log_probability - exact).abs();
        max_gap = max_gap.max(gap);
        assert!(gap < 1e-14, "exact-sum gap {gap} on {}", case.name);
    }
    println!("[next-token-picker] exact two-pass sum gap: max |delta| = {max_gap:.3e}");
}

fn exact_log_probability(scores: &NextTokenScoreVector, case: &NextTokenVectorCase, chosen_token_id: i64) -> f64 {
    let nb_tokens = case.nb_scores;
    let rule = &case.rule;
    let state = &case.grammar_state;
    let (text_first, text_end, timestamps_first, timestamps_end) = zones_of(nb_tokens, rule, state);
    let is_suppressed = |token_id: usize| {
        rule.suppress_tokens.iter().any(|id| *id == token_id as i64)
            || (state.is_first_generated_step
                && rule.begin_suppress_tokens.iter().any(|id| *id == token_id as i64))
    };
    let chosen_score = scores.get_score_at(chosen_token_id as usize);
    let mut best_gate_text = f64::NEG_INFINITY;
    for token_id in text_first..text_end {
        if state.has_timestamps && token_id == rule.no_timestamps_id as usize {
            continue;
        }
        best_gate_text = best_gate_text.max(scores.get_score_at(token_id));
    }
    let timestamps_log_sum_exp = if timestamps_first < timestamps_end {
        let best = (timestamps_first..timestamps_end)
            .map(|token_id| scores.get_score_at(token_id))
            .fold(f64::NEG_INFINITY, f64::max);
        best + compensated_ln_of_sum((timestamps_first..timestamps_end).map(|token_id| {
            (scores.get_score_at(token_id) - best).exp()
        }))
    } else {
        f64::NEG_INFINITY
    };
    let is_timestamp_dominant = timestamps_log_sum_exp > best_gate_text;
    let mut mass = 0.0_f64;
    if !is_timestamp_dominant {
        let text_terms = (text_first..text_end)
            .filter(|token_id| !(state.has_timestamps && *token_id == rule.no_timestamps_id as usize))
            .filter(|token_id| !is_suppressed(*token_id))
            .map(|token_id| (scores.get_score_at(token_id) - chosen_score).exp());
        mass += compensated_ln_of_sum(text_terms).exp();
    }
    mass += (timestamps_log_sum_exp - chosen_score).exp();

    -mass.ln()
}

/// Neumaier-compensated sum of non-negative terms, returned as a value.
fn compensated_ln_of_sum(terms: impl Iterator<Item = f64>) -> f64 {
    let mut sum = 0.0_f64;
    let mut compensation = 0.0_f64;
    for term in terms {
        let next = sum + term;
        if sum.abs() >= term.abs() {
            compensation += (sum - next) + term;
        } else {
            compensation += (term - next) + sum;
        }
        sum = next;
    }

    (sum + compensation).ln()
}

fn zones_of(nb_tokens: usize, rule: &TokenRule, state: &GrammarState) -> (usize, usize, usize, usize) {
    if !state.has_timestamps {
        return (0, nb_tokens, 0, 0);
    }
    let eos = rule.eos_id as usize;
    let ts_begin = rule.timestamp_begin_id as usize;
    if state.is_first_generated_step {
        let end = (ts_begin + rule.max_initial_timestamp_index as usize + 1).min(nb_tokens);
        return (0, 0, ts_begin, end);
    }
    if state.last_is_timestamp && state.penultimate_is_timestamp {
        return (0, ts_begin.min(nb_tokens), 0, 0);
    }
    let is_open = state.last_is_timestamp && !state.penultimate_is_timestamp;
    let first_ts = if state.last_timestamp_id < 0 {
        ts_begin
    } else if is_open {
        state.last_timestamp_id as usize
    } else {
        state.last_timestamp_id as usize + 1
    };

    (if is_open { eos } else { 0 }, ts_begin.min(nb_tokens), first_ts, nb_tokens)
}

#[test]
fn rejects_a_step_where_the_rules_forbid_every_token() {
    let mut dense = vec![0.0_f32; VOCABULARY_SIZE];
    dense[400] = 5.0;
    let mut bytes = Vec::with_capacity(dense.len() * 4);
    for score in &dense {
        bytes.extend_from_slice(&score.to_le_bytes());
    }
    let scores = NextTokenScoreVector::from_little_endian(&bytes, VOCABULARY_SIZE).expect("valid scores");
    let rule = TokenRule {
        eos_id: EOS_ID as i64,
        no_timestamps_id: NO_TIMESTAMPS_ID as i64,
        timestamp_begin_id: TIMESTAMP_BEGIN as i64,
        max_initial_timestamp_index: 50,
        suppress_tokens: (0..TIMESTAMP_BEGIN as i64).collect(),
        begin_suppress_tokens: vec![220],
    };
    let picker = NextTokenPicker::from_rule(&rule).expect("valid rule");
    let closed_segment = grammar_state(true, true, 50_390, false, true);

    let error = picker.pick(&scores, &closed_segment).err().expect("no allowed token");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(
        error.to_string(),
        "Whisper decode step found no allowed token: the rules forbid the whole vocabulary"
    );
}

#[test]
fn matches_the_typescript_picker_on_dense_scores() {
    let rule = rule();
    let picker = NextTokenPicker::from_rule(&rule).expect("valid rule");
    let states = [
        grammar_state(true, false, 50_390, false, true),
        grammar_state(true, true, 50_390, false, true),
        grammar_state(false, true, -1, true, true),
        grammar_state(false, true, -1, false, false),
    ];
    let mut max_gap = 0.0_f64;
    for (state_index, state) in states.iter().enumerate() {
        for regime in 0..3 {
            let scores = dense_scores(regime, state_index as i64);
            let mut bytes = Vec::with_capacity(scores.len() * 4);
            for score in &scores {
                bytes.extend_from_slice(&score.to_le_bytes());
            }
            let score_vector = NextTokenScoreVector::from_little_endian(&bytes, VOCABULARY_SIZE).expect("scores");
            let pick = picker.pick(&score_vector, state).expect("pick");
            let (reference_token_id, reference_log_probability) = reference_pick(&scores, &rule, state);
            assert_eq!(pick.token_id, reference_token_id, "token mismatch regime {regime} state {state_index}");
            let gap = (pick.log_probability - reference_log_probability).abs();
            max_gap = max_gap.max(gap);
            assert!(
                gap < 2e-4,
                "confidence gap {gap} regime {regime} state {state_index}: got {}, reference {reference_log_probability}",
                pick.log_probability,
            );
        }
    }
    println!("[next-token-picker] dense scores vs TS shortlist: max |delta| = {max_gap:.3e}");
}

#[test]
fn prints_the_average_pick_time() {
    let scores = dense_scores(1, 7);
    let mut bytes = Vec::with_capacity(scores.len() * 4);
    for score in &scores {
        bytes.extend_from_slice(&score.to_le_bytes());
    }
    let score_vector = NextTokenScoreVector::from_little_endian(&bytes, VOCABULARY_SIZE).expect("scores");
    let picker = NextTokenPicker::from_rule(&rule()).expect("valid rule");
    let state = grammar_state(true, false, 50_390, false, true);
    let nb_iterations = if cfg!(debug_assertions) { 5 } else { 200 };
    let started_at = Instant::now();
    for _ in 0..nb_iterations {
        let _ = picker.pick(&score_vector, &state).expect("pick");
    }
    let average_ms = started_at.elapsed().as_secs_f64() * 1000.0 / nb_iterations as f64;
    println!("[next-token-picker] average pick time: {average_ms:.3} ms/step ({nb_iterations} iterations)");
    if !cfg!(debug_assertions) {
        assert!(average_ms < 1.0, "pick time {average_ms} ms/step exceeds the 1 ms budget");
    }
}

#[test]
fn prints_the_average_pick_time_on_the_full_text_range() {
    let dense_scores = dense_scores(1, 7);
    let mut wide_scores = dense_scores.clone();
    for (token_id, score) in wide_scores.iter_mut().enumerate() {
        *score -= token_id as f32 * 0.002;
    }
    let picker = NextTokenPicker::from_rule(&rule()).expect("valid rule");
    // a closed segment generating text: the allowed text range is the whole
    // text side of the vocabulary (0..timestamp_begin), ~50 364 tokens
    let state = grammar_state(false, false, 50_390, false, true);
    let nb_iterations = if cfg!(debug_assertions) { 5 } else { 200 };
    for (label, scores) in [("dense", &dense_scores), ("wide-tail", &wide_scores)] {
        let bytes = encode_scores(scores);
        let score_vector = NextTokenScoreVector::from_little_endian(&bytes, VOCABULARY_SIZE).expect("scores");
        let started_at = Instant::now();
        for _ in 0..nb_iterations {
            let _ = picker.pick(&score_vector, &state).expect("pick");
        }
        let average_ms = started_at.elapsed().as_secs_f64() * 1000.0 / nb_iterations as f64;
        println!(
            "[next-token-picker] average full-text pick time ({label}): {average_ms:.3} ms/step ({nb_iterations} iterations)"
        );
        if !cfg!(debug_assertions) {
            assert!(
                average_ms < 2.0,
                "full-text pick time {average_ms} ms/step exceeds the 2 ms budget"
            );
        }
    }
}

fn encode_scores(scores: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(scores.len() * 4);
    for score in scores {
        bytes.extend_from_slice(&score.to_le_bytes());
    }

    bytes
}

fn dense_scores(regime: usize, seed: i64) -> Vec<f32> {
    let mut state = seed * 7_919 + regime as i64 * 1_049 + 12_345;
    let mut scores = Vec::with_capacity(VOCABULARY_SIZE);
    for token_id in 0..VOCABULARY_SIZE {
        state = (state * 1_103_515_245 + 12_345) & 0x7fff_ffff;
        let uniform = state as f64 / 0x7fff_ffff as f64;
        let value = match regime {
            0 => uniform * 2.0 - 9.0,
            1 => uniform * 4.0 - 10.0,
            _ => -5.0 + 10.0 * token_id as f64 / VOCABULARY_SIZE as f64 + uniform * 0.01,
        };
        scores.push(value as f32);
    }
    if regime == 1 {
        scores[1234] = 12.0;
        scores[40_000] = 11.0;
    }

    scores
}

/// The TypeScript picker with its shortlist confidence: the exact log-sum-exp
/// bound of the tokens kept within the negligible gap, plus the timestamps.
fn reference_pick(scores: &[f32], rule: &TokenRule, state: &GrammarState) -> (i64, f64) {
    let (text_first, text_end, timestamps_first, timestamps_end) = if state.has_timestamps {
        let eos = rule.eos_id as usize;
        let ts_begin = rule.timestamp_begin_id as usize;
        if state.is_first_generated_step {
            let end = (ts_begin + rule.max_initial_timestamp_index as usize + 1).min(scores.len());
            (0, 0, ts_begin, end)
        } else if state.last_is_timestamp && state.penultimate_is_timestamp {
            (0, ts_begin.min(scores.len()), 0, 0)
        } else {
            let is_open = state.last_is_timestamp && !state.penultimate_is_timestamp;
            let first_ts = if state.last_timestamp_id < 0 {
                ts_begin
            } else if is_open {
                state.last_timestamp_id as usize
            } else {
                state.last_timestamp_id as usize + 1
            };
            (if is_open { eos } else { 0 }, ts_begin.min(scores.len()), first_ts, scores.len())
        }
    } else {
        (0, scores.len(), 0, 0)
    };
    let is_suppressed = |token_id: usize| {
        rule.suppress_tokens.iter().any(|id| *id == token_id as i64)
            || (state.is_first_generated_step
                && rule.begin_suppress_tokens.iter().any(|id| *id == token_id as i64))
    };
    let mut best_raw_text = f64::NEG_INFINITY;
    let mut best_text_id: i64 = -1;
    let mut best_text_score = f64::NEG_INFINITY;
    for token_id in text_first..text_end {
        if state.has_timestamps && token_id == rule.no_timestamps_id as usize {
            continue;
        }
        let score = f64::from(scores[token_id]);
        if score > best_raw_text {
            best_raw_text = score;
        }
        if is_suppressed(token_id) {
            continue;
        }
        if score > best_text_score {
            best_text_score = score;
            best_text_id = token_id as i64;
        }
    }
    let mut best_ts_id: i64 = -1;
    let mut best_ts_score = f64::NEG_INFINITY;
    for token_id in timestamps_first..timestamps_end {
        let score = f64::from(scores[token_id]);
        if score > best_ts_score {
            best_ts_score = score;
            best_ts_id = token_id as i64;
        }
    }
    let combined_ts = if best_ts_score == f64::NEG_INFINITY {
        f64::NEG_INFINITY
    } else {
        let mass: f64 = (timestamps_first..timestamps_end)
            .map(|token_id| (f64::from(scores[token_id]) - best_ts_score).exp())
            .sum();
        best_ts_score + mass.ln()
    };
    let timestamps_win = combined_ts > best_raw_text;
    let (chosen_id, chosen_score) = if timestamps_win || best_ts_score > best_text_score {
        (best_ts_id, best_ts_score)
    } else {
        (best_text_id, best_text_score)
    };
    let mut share = 0.0_f64;
    if !timestamps_win {
        for token_id in text_first..text_end {
            if state.has_timestamps && token_id == rule.no_timestamps_id as usize {
                continue;
            }
            if is_suppressed(token_id) {
                continue;
            }
            let score = f64::from(scores[token_id]);
            if score > best_text_score - 20.0 {
                share += (score - chosen_score).exp();
            }
        }
    }
    share += (combined_ts - chosen_score).exp();

    (chosen_id, -share.ln())
}
