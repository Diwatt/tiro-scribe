use tiro_dsp::mel::MelSpectrogramResult;

#[test]
fn encodes_values_as_little_endian_f32_bytes() {
    let values = [1.0_f32, -0.5_f32];

    let result = MelSpectrogramResult::from_values(&values, 1, 2);

    let mut expected = Vec::new();
    expected.extend_from_slice(&1.0_f32.to_le_bytes());
    expected.extend_from_slice(&(-0.5_f32).to_le_bytes());
    assert_eq!(result.data_f32_le, expected);
    assert_eq!(result.num_frames, 1);
    assert_eq!(result.num_mel_bins, 2);
}

#[test]
fn encodes_empty_values_with_the_requested_shape() {
    let result = MelSpectrogramResult::from_values(&[], 0, 80);

    assert!(result.data_f32_le.is_empty());
    assert_eq!(result.num_frames, 0);
    assert_eq!(result.num_mel_bins, 80);
}
