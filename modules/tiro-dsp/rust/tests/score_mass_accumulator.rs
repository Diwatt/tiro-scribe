use tiro_dsp::whisper::decoding::score_mass_accumulator::ScoreMassAccumulator;

#[test]
fn returns_negative_infinity_without_any_score() {
    let mass = ScoreMassAccumulator::new();

    assert_eq!(mass.get_log_sum_exp(), f64::NEG_INFINITY);
}

#[test]
fn matches_the_direct_log_sum_exp() {
    let scores = [1.0_f64, 2.0, -0.5, 2.5, 0.0];
    let best = 2.5_f64;
    let direct = best + scores.iter().map(|score| (score - best).exp()).sum::<f64>().ln();
    let mut mass = ScoreMassAccumulator::new();
    for score in scores {
        mass.add(score);
    }

    assert!((mass.get_log_sum_exp() - direct).abs() < 1e-12);
}

#[test]
fn ignores_negative_infinity_scores() {
    let mut mass = ScoreMassAccumulator::new();
    mass.add(f64::NEG_INFINITY);
    mass.add(3.0);
    mass.add(f64::NEG_INFINITY);

    assert!((mass.get_log_sum_exp() - 3.0).abs() < 1e-12);
}

#[test]
fn poisons_the_result_on_nan() {
    let mut mass = ScoreMassAccumulator::new();
    mass.add(1.0);
    mass.add(f64::NAN);

    assert!(mass.get_log_sum_exp().is_nan());
}

#[test]
fn raises_the_maximum_incrementally() {
    let mut mass = ScoreMassAccumulator::new();
    mass.add(-10.0);
    mass.add(5.0);

    let expected = 5.0_f64 + (1.0 + (-15.0_f64).exp()).ln();
    assert!((mass.get_log_sum_exp() - expected).abs() < 1e-12);
}

#[test]
fn skips_terms_more_than_the_margin_below_the_maximum() {
    let mut mass = ScoreMassAccumulator::new();
    mass.add(0.0);
    mass.add(-ScoreMassAccumulator::NEGLIGIBLE_MARGIN - 1.0);
    mass.add(-500.0);

    assert_eq!(mass.get_log_sum_exp(), 0.0);
}

#[test]
fn keeps_terms_at_the_margin_boundary() {
    let mut mass = ScoreMassAccumulator::new();
    mass.add(0.0);
    mass.add(-ScoreMassAccumulator::NEGLIGIBLE_MARGIN);

    let expected = (1.0 + (-ScoreMassAccumulator::NEGLIGIBLE_MARGIN).exp()).ln();
    assert!((mass.get_log_sum_exp() - expected).abs() < 1e-12);
}
