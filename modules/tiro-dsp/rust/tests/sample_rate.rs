use tiro_dsp::sample_rate::SampleRate;
use tiro_dsp::TiroDspException;

#[test]
fn exposes_a_positive_rate_in_hertz() {
    let sample_rate = SampleRate::new(16000).expect("valid rate");

    assert_eq!(sample_rate.get_hz(), 16000.0);
}

#[test]
fn rejects_a_zero_rate() {
    let error = SampleRate::new(0).err().expect("zero rate is rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(error.to_string(), "sampleRateHz must be positive");
}

#[test]
fn rejects_a_negative_rate() {
    let error = SampleRate::new(-16000).err().expect("negative rate is rejected");

    assert_eq!(error.to_string(), "sampleRateHz must be positive");
}
