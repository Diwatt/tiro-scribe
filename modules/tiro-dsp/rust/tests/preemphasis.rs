use tiro_dsp::preemphasis::Preemphasis;
use tiro_dsp::TiroDspException;

#[test]
fn accepts_the_zero_coefficient() {
    let preemphasis = Preemphasis::new(0.0).expect("zero coeff is valid");

    assert_eq!(preemphasis.get_coeff(), 0.0);
}

#[test]
fn accepts_the_unit_coefficient() {
    let preemphasis = Preemphasis::new(1.0).expect("unit coeff is valid");

    assert_eq!(preemphasis.get_coeff(), 1.0);
}

#[test]
fn stores_the_coefficient_as_f32() {
    let preemphasis = Preemphasis::new(0.97).expect("0.97 is valid");

    assert_eq!(preemphasis.get_coeff(), 0.97_f64 as f32);
}

#[test]
fn rejects_a_negative_coefficient() {
    let error = Preemphasis::new(-0.1).err().expect("negative coeff is rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(error.to_string(), "preemphCoeff must be in [0, 1]");
}

#[test]
fn rejects_a_coefficient_above_one() {
    let error = Preemphasis::new(1.5).err().expect("coeff above one is rejected");

    assert_eq!(error.to_string(), "preemphCoeff must be in [0, 1]");
}

#[test]
fn rejects_a_nan_coefficient() {
    let error = Preemphasis::new(f64::NAN).err().expect("NaN coeff is rejected");

    assert_eq!(error.to_string(), "preemphCoeff must be in [0, 1]");
}
