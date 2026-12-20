mod test_fixture;

use tiro_dsp::prosody::voice_periodicity_analyzer::VoicePeriodicityAnalyzer;
use test_fixture::TestFixture;

#[test]
fn requires_a_voiced_frame() {
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let mut analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, false);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn rejects_a_short_turn() {
    let samples = TestFixture::decode_f32_bytes(&TestFixture::encode_f32_bytes(&vec![0.1_f32; 500]));
    let mut analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn measures_a_harmonic_tone() {
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let mut analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);

    let value = analyzer.measure().expect("a harmonic tone measures");

    assert!(value.is_finite());
    assert!(value > 0.0);
}
