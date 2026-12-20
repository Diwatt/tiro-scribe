use tiro_dsp::whisper::soft_knee::SoftKnee;

#[test]
fn keeps_values_below_the_knee_untouched() {
    assert_eq!(SoftKnee::apply(0.5), 0.5);
    assert_eq!(SoftKnee::apply(-SoftKnee::KNEE), -SoftKnee::KNEE);
}

#[test]
fn compresses_values_above_the_knee_below_the_ceiling() {
    let compressed = SoftKnee::apply(2.0);

    assert!(compressed > SoftKnee::KNEE);
    assert!(compressed < SoftKnee::CEILING);
}

#[test]
fn keeps_the_sign_of_the_value() {
    assert!(SoftKnee::apply(-2.0) < 0.0);
    assert!(SoftKnee::apply(2.0) > 0.0);
}

#[test]
fn approaches_the_ceiling_for_large_values() {
    let compressed = SoftKnee::apply(1e6);

    assert!(compressed < 1.0);
    assert!((compressed - SoftKnee::CEILING).abs() < 1e-6);
}

#[test]
fn propagates_nan() {
    assert!(SoftKnee::apply(f64::NAN).is_nan());
}
