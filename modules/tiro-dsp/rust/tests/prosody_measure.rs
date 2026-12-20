use tiro_dsp::TiroDsp;
use tiro_dsp::prosody::high_frequency_energy_analyzer::HighFrequencyEnergyAnalyzer;
use tiro_dsp::prosody::voice_periodicity_analyzer::VoicePeriodicityAnalyzer;

fn encode(samples: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for sample in samples {
        bytes.extend_from_slice(&sample.to_le_bytes());
    }

    bytes
}

fn decode(bytes: &[u8]) -> Vec<f64> {
    bytes
        .chunks_exact(4)
        .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]) as f64)
        .collect()
}

fn harmonic(seconds: f64, sample_rate_hz: f64) -> Vec<f32> {
    let nb_samples = (seconds * sample_rate_hz) as usize;
    (0..nb_samples)
        .map(|index| {
            let time = index as f64 / sample_rate_hz;
            let value = (2.0 * std::f64::consts::PI * 220.0 * time).sin()
                + 0.5 * (2.0 * std::f64::consts::PI * 440.0 * time).sin();
            (value / 1.5) as f32
        })
        .collect()
}

#[test]
fn voice_periodicity_requires_a_voiced_frame() {
    let samples = decode(&encode(&harmonic(1.0, 16000.0)));
    let mut analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, false);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn voice_periodicity_rejects_a_short_turn() {
    let samples = decode(&encode(&vec![0.1_f32; 500]));
    let mut analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn voice_periodicity_measures_a_harmonic_tone() {
    let samples = decode(&encode(&harmonic(1.0, 16000.0)));
    let mut analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);

    let value = analyzer.measure().expect("a harmonic tone measures");

    assert!(value.is_finite());
    assert!(value > 0.0);
}

#[test]
fn high_frequency_energy_requires_a_voiced_frame() {
    let samples = decode(&encode(&harmonic(1.0, 16000.0)));
    let flags = vec![0_u8; 200];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn high_frequency_energy_rejects_a_short_turn() {
    let samples = decode(&encode(&vec![0.1_f32; 200]));
    let flags = vec![1_u8; 10];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    assert_eq!(analyzer.measure(), None);
}

#[test]
fn high_frequency_energy_measures_silence_as_negative_infinity() {
    let samples = decode(&encode(&vec![0.0_f32; 16000]));
    let flags = vec![1_u8; 200];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let value = analyzer.measure().expect("a voiced frame measures");

    assert_eq!(value, f64::NEG_INFINITY);
}

#[test]
fn high_frequency_energy_measures_a_harmonic_tone() {
    let samples = decode(&encode(&harmonic(1.0, 16000.0)));
    let flags = vec![1_u8; 200];
    let mut analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let value = analyzer.measure().expect("a voiced frame measures");

    assert!(value.is_finite());
}

#[test]
fn uniffi_entry_points_validate_their_inputs() {
    let dsp = TiroDsp::new();
    let invalid_bytes = dsp.measure_voice_periodicity_db(vec![1, 2, 3], 16000, true);
    let zero_rate = dsp.measure_voice_periodicity_db(vec![0; 4], 0, true);
    let negative_rate = dsp.measure_voice_periodicity_db(vec![0; 4], -16000, true);

    assert!(invalid_bytes.is_err());
    assert!(zero_rate.is_err());
    assert!(negative_rate.is_err());
}

#[test]
fn uniffi_entry_points_measure_the_same_samples_as_the_core() {
    let dsp = TiroDsp::new();
    let encoded = encode(&harmonic(1.0, 16000.0));
    let samples = decode(&encoded);
    let flags = vec![1_u8; 200];
    let mut periodicity_analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);
    let mut high_frequency_analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let periodicity = dsp.measure_voice_periodicity_db(encoded.clone(), 16000, true).expect("valid input");
    let high_frequency =
        dsp.measure_high_frequency_energy_ratio_db(encoded, 16000, flags.clone()).expect("valid input");

    assert_eq!(periodicity, periodicity_analyzer.measure());
    assert_eq!(high_frequency, high_frequency_analyzer.measure());
}
