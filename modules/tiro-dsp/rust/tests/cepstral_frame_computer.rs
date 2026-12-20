mod test_fixture;

use tiro_dsp::prosody::cepstral_frame_computer::CepstralFrameComputer;
use test_fixture::TestFixture;

#[test]
fn computes_finite_non_negative_bins_for_a_harmonic_frame() {
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let mut computer = CepstralFrameComputer::new(16000.0, 800);

    let flattened = computer.compute_frame(&samples, 0);

    assert!(flattened.iter().all(|value| value.is_finite()));
    assert!(flattened.iter().all(|value| *value >= 0.0));
    assert!(flattened.iter().any(|value| *value > 0.0));
}

#[test]
fn computes_a_finite_flattened_silence_frame() {
    let samples = vec![0.0_f64; 800];
    let mut computer = CepstralFrameComputer::new(16000.0, 800);

    let flattened = computer.compute_frame(&samples, 0);

    assert!(flattened.iter().all(|value| value.is_finite()));
    assert!(flattened.iter().all(|value| *value >= 0.0));
}
