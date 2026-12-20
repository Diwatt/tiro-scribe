use tiro_dsp::decoded_pcm16::DecodedPcm16;

#[test]
fn decodes_little_endian_signed_samples_to_unit_scale() {
    let bytes = [0x00, 0x40, 0x00, 0x80];

    let decoded = DecodedPcm16::from_little_endian(&bytes).expect("valid pcm16 payload");

    assert_eq!(decoded.get_samples(), &[0.5_f32, -1.0_f32]);
}

#[test]
fn rejects_an_empty_payload() {
    let error = DecodedPcm16::from_little_endian(&[]).err().expect("empty payload is rejected");

    assert_eq!(error.to_string(), "PCM input is empty");
}

#[test]
fn rejects_an_odd_byte_length() {
    let error = DecodedPcm16::from_little_endian(&[0x00, 0x40, 0x00])
        .err()
        .expect("odd length is rejected");

    assert_eq!(error.to_string(), "PCM input must be a 16-bit little-endian byte buffer");
}
