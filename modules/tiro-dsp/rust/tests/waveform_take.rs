use tiro_dsp::whisper::waveform_take::WaveformTake;
use tiro_dsp::TiroDspException;

fn encode_f32_le(samples: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for sample in samples {
        bytes.extend_from_slice(&sample.to_le_bytes());
    }

    bytes
}

#[test]
fn reads_little_endian_samples_in_place() {
    let bytes = encode_f32_le(&[1.5, -2.25, 0.0]);
    let take = WaveformTake::from_little_endian(&bytes).expect("valid take");

    assert_eq!(take.get_nb_samples(), 3);
    assert_eq!(take.get_sample_at(0), 1.5_f32);
    assert_eq!(take.get_sample_at(1), -2.25_f32);
    assert_eq!(take.get_sample_at(2), 0.0_f32);
}

#[test]
fn accepts_an_empty_take() {
    let take = WaveformTake::from_little_endian(&[]).expect("valid take");

    assert_eq!(take.get_nb_samples(), 0);
}

#[test]
fn rejects_a_malformed_byte_length() {
    let error = WaveformTake::from_little_endian(&[0, 1, 2]).err().expect("malformed rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(error.to_string(), "samples must be a little-endian float32 byte buffer");
}
