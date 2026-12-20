use tiro_dsp::whisper::waveform_level::WaveformLevel;
use tiro_dsp::whisper::waveform_take::WaveformTake;

fn encode_f32_le(samples: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for sample in samples {
        bytes.extend_from_slice(&sample.to_le_bytes());
    }

    bytes
}

#[test]
fn measures_the_mean_and_the_centered_rms() {
    let bytes = encode_f32_le(&[0.5, -0.5, 0.5, -0.5]);
    let take = WaveformTake::from_little_endian(&bytes).expect("valid take");

    let level = WaveformLevel::measure(&take);

    assert_eq!(level.get_mean(), 0.0);
    assert_eq!(level.get_rms(), 0.5);
    assert_eq!(level.get_rms_dbfs(), 20.0 * 0.5_f64.log10());
}

#[test]
fn keeps_the_rms_centered_on_a_dc_offset() {
    let bytes = encode_f32_le(&[0.8, -0.2, 0.8, -0.2]);
    let take = WaveformTake::from_little_endian(&bytes).expect("valid take");

    let level = WaveformLevel::measure(&take);

    assert!((level.get_mean() - 0.3).abs() < 1e-6);
    assert!((level.get_rms() - 0.5).abs() < 1e-6);
}

#[test]
fn returns_a_zero_level_for_an_empty_take() {
    let take = WaveformTake::from_little_endian(&[]).expect("valid take");

    let level = WaveformLevel::measure(&take);

    assert_eq!(level.get_mean(), 0.0);
    assert_eq!(level.get_rms(), 0.0);
}

#[test]
fn measures_a_pure_dc_offset_as_zero_rms() {
    let bytes = encode_f32_le(&[0.25; 8]);
    let take = WaveformTake::from_little_endian(&bytes).expect("valid take");

    let level = WaveformLevel::measure(&take);

    assert_eq!(level.get_mean(), 0.25);
    assert_eq!(level.get_rms(), 0.0);
}

#[test]
fn propagates_nan_through_the_measure() {
    let bytes = encode_f32_le(&[0.0, f32::NAN]);
    let take = WaveformTake::from_little_endian(&bytes).expect("valid take");

    let level = WaveformLevel::measure(&take);

    assert!(level.get_mean().is_nan());
    assert!(level.get_rms().is_nan());
    assert!(level.get_rms_dbfs().is_nan());
}
