use tiro_dsp::decoded_pcm_float32::DecodedPcmFloat32;

#[test]
fn decodes_little_endian_float_samples_to_f64() {
    let mut bytes = Vec::new();
    bytes.extend_from_slice(&0.25_f32.to_le_bytes());
    bytes.extend_from_slice(&(-0.5_f32).to_le_bytes());

    let decoded = DecodedPcmFloat32::from_little_endian(&bytes).expect("valid float payload");

    assert_eq!(decoded.get_samples(), &[0.25_f64, -0.5_f64]);
}

#[test]
fn accepts_an_empty_payload_as_no_samples() {
    let decoded = DecodedPcmFloat32::from_little_endian(&[]).expect("empty payload is valid");

    assert!(decoded.get_samples().is_empty());
}

#[test]
fn rejects_a_byte_length_that_is_not_a_multiple_of_four() {
    let error = DecodedPcmFloat32::from_little_endian(&[1, 2, 3])
        .err()
        .expect("three bytes are rejected");

    assert_eq!(error.to_string(), "samples must be a little-endian float32 byte buffer");
}
