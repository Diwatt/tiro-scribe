mod test_fixture;

use tiro_dsp::prosody::high_frequency_energy_analyzer::HighFrequencyEnergyAnalyzer;
use test_fixture::TestFixture;

#[test]
fn requires_a_voiced_frame() {
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let flags = vec![0_u8; 200];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn rejects_a_short_turn() {
    let samples = TestFixture::decode_f32_bytes(&TestFixture::encode_f32_bytes(&vec![0.1_f32; 200]));
    let flags = vec![1_u8; 10];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn measures_silence_as_negative_infinity() {
    let samples = TestFixture::decode_f32_bytes(&TestFixture::encode_f32_bytes(&vec![0.0_f32; 16000]));
    let flags = vec![1_u8; 200];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let value = analyzer.measure().expect("a voiced frame measures");

    assert_eq!(value, f64::NEG_INFINITY);
}

#[test]
fn measures_a_harmonic_tone() {
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let flags = vec![1_u8; 200];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let value = analyzer.measure().expect("a voiced frame measures");

    assert!(value.is_finite());
}
