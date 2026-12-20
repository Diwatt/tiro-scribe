use tiro_dsp::whisper::gain_policy::GainPolicy;
use tiro_dsp::whisper::waveform_gain::WaveformGain;
use tiro_dsp::whisper::waveform_level::WaveformLevel;
use tiro_dsp::whisper::waveform_take::WaveformTake;

fn encode_f32_le(samples: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for sample in samples {
        bytes.extend_from_slice(&sample.to_le_bytes());
    }

    bytes
}

fn gain_of(samples: &[f32]) -> Option<WaveformGain> {
    let bytes = encode_f32_le(samples);
    let take = WaveformTake::from_little_endian(&bytes).expect("valid take");

    GainPolicy::get_gain_of(&WaveformLevel::measure(&take))
}

#[test]
fn returns_none_for_digital_silence() {
    assert!(gain_of(&[0.0; 8]).is_none());
}

#[test]
fn returns_none_for_the_noise_floor() {
    let hiss = [0.0003_f32, -0.0003, 0.0003, -0.0003];

    assert!(gain_of(&hiss).is_none());
}

#[test]
fn lifts_a_quiet_take_toward_the_target() {
    let quiet = [0.05_f32, -0.05, 0.05, -0.05];

    let gain = gain_of(&quiet).expect("gain granted");

    assert!((gain.get_factor() - 2.0).abs() < 1e-6);
}

#[test]
fn caps_the_gain_at_the_ceiling() {
    let very_quiet = [0.01_f32, -0.01, 0.01, -0.01];

    let gain = gain_of(&very_quiet).expect("gain granted");

    let expected_factor = 10.0_f64.powf(GainPolicy::MAX_GAIN_DB / 20.0);
    assert!((gain.get_factor() - expected_factor).abs() < 1e-9);
}

#[test]
fn returns_none_when_the_take_is_already_at_the_target() {
    let loud = [0.2_f32, -0.2, 0.2, -0.2];

    assert!(gain_of(&loud).is_none());
}

#[test]
fn returns_the_mean_to_remove() {
    let offset = [0.35_f32, 0.25, 0.35, 0.25];

    let gain = gain_of(&offset).expect("gain granted");

    assert!((gain.get_mean() - 0.3).abs() < 1e-6);
    assert!((gain.get_factor() - 2.0).abs() < 1e-6);
}

#[test]
fn propagates_nan_to_the_gain() {
    let broken = [0.0_f32, f32::NAN];

    let gain = gain_of(&broken).expect("gain propagates");

    assert!(gain.get_mean().is_nan());
    assert!(gain.get_factor().is_nan());
}
