mod test_fixture;

use tiro_dsp::prosody::high_frequency_energy_analyzer::HighFrequencyEnergyAnalyzer;
use tiro_dsp::prosody::voice_periodicity_analyzer::VoicePeriodicityAnalyzer;
use tiro_dsp::{TiroDsp, TiroDspException};
use test_fixture::TestFixture;

#[test]
fn compute_mel_filter_bank_returns_little_endian_frames() {
    let pcm16 = TestFixture::synthesize_sinusoid_pcm16(440.0, 10000.0, 1600, 16000.0);
    let bytes = TestFixture::encode_pcm16_bytes(&pcm16);
    let dsp = TiroDsp::new();

    let filter_bank = dsp
        .compute_mel_filter_bank(bytes, 16000, 80, 10.0, 25.0)
        .expect("filter bank");

    assert_eq!(filter_bank.num_frames, 1 + (1600 - 400) / 160);
    assert_eq!(filter_bank.num_mel_bins, 80);
    assert_eq!(
        filter_bank.data_f32_le.len() as u32,
        filter_bank.num_frames * filter_bank.num_mel_bins * 4
    );
}

#[test]
fn compute_log_mel_spectrogram_returns_little_endian_frames() {
    let pcm16 = TestFixture::synthesize_sinusoid_pcm16(440.0, 10000.0, 1600, 16000.0);
    let bytes = TestFixture::encode_pcm16_bytes(&pcm16);
    let dsp = TiroDsp::new();

    let log_mel = dsp
        .compute_log_mel_spectrogram(bytes, 16000, 128, 10.0, 25.0, 0.97)
        .expect("log-mel");

    assert_eq!(log_mel.num_frames, 10);
    assert_eq!(log_mel.num_mel_bins, 128);
    assert_eq!(
        log_mel.data_f32_le.len() as u32,
        log_mel.num_frames * log_mel.num_mel_bins * 4
    );
    for chunk in log_mel.data_f32_le.chunks_exact(4) {
        let value = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        assert!(value.is_finite());
    }
}

#[test]
fn compute_mel_filter_bank_rejects_invalid_input() {
    let dsp = TiroDsp::new();
    let valid = TestFixture::encode_pcm16_bytes(&[1000_i16; 400]);

    assert!(matches!(
        dsp.compute_mel_filter_bank(Vec::new(), 16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(vec![0, 1, 2], 16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 0, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), -16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, 2, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, -1, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, 80, 0.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_log_mel_spectrogram(valid, 16000, 128, 10.0, 25.0, 1.5),
        Err(TiroDspException::InvalidInput { .. })
    ));
}

#[test]
fn prosody_entry_points_validate_their_inputs() {
    let dsp = TiroDsp::new();
    let invalid_bytes = dsp.measure_voice_periodicity_db(vec![1, 2, 3], 16000, true);
    let zero_rate = dsp.measure_voice_periodicity_db(vec![0; 4], 0, true);
    let negative_rate = dsp.measure_voice_periodicity_db(vec![0; 4], -16000, true);
    let high_frequency_zero_rate = dsp.measure_high_frequency_energy_ratio_db(vec![0; 4], 0, vec![1]);

    assert!(invalid_bytes.is_err());
    assert!(zero_rate.is_err());
    assert!(negative_rate.is_err());
    assert!(high_frequency_zero_rate.is_err());
}

#[test]
fn prosody_entry_points_measure_the_same_samples_as_the_core() {
    let dsp = TiroDsp::new();
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let flags = vec![1_u8; 200];
    let mut periodicity_analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);
    let mut high_frequency_analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let periodicity = dsp
        .measure_voice_periodicity_db(encoded.clone(), 16000, true)
        .expect("valid input");
    let high_frequency = dsp
        .measure_high_frequency_energy_ratio_db(encoded, 16000, flags.clone())
        .expect("valid input");

    assert_eq!(periodicity, periodicity_analyzer.measure());
    assert_eq!(high_frequency, high_frequency_analyzer.measure());
}
