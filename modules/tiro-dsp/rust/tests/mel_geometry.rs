use tiro_dsp::mel_geometry::MelGeometry;

#[test]
fn exposes_the_validated_geometry() {
    let geometry = MelGeometry::new(16000, 80, 10.0, 25.0).expect("valid geometry");

    assert_eq!(geometry.get_sample_rate_hz(), 16000.0);
    assert_eq!(geometry.get_num_mel_bins(), 80);
    assert_eq!(geometry.get_frame_shift_ms(), 10.0);
    assert_eq!(geometry.get_frame_length_ms(), 25.0);
}

#[test]
fn rejects_a_non_positive_sample_rate() {
    let error = MelGeometry::new(0, 80, 10.0, 25.0).err().expect("zero rate is rejected");

    assert_eq!(error.to_string(), "sampleRateHz must be positive");
}

#[test]
fn rejects_fewer_than_three_mel_bins() {
    let error = MelGeometry::new(16000, 2, 10.0, 25.0).err().expect("two bins are rejected");

    assert_eq!(error.to_string(), "numMelBins must be at least 3");
}

#[test]
fn rejects_a_non_positive_frame_shift() {
    let error = MelGeometry::new(16000, 80, 0.0, 25.0).err().expect("zero shift is rejected");

    assert_eq!(error.to_string(), "frameShiftMs and frameLengthMs must be positive");
}

#[test]
fn rejects_a_non_positive_frame_length() {
    let error = MelGeometry::new(16000, 80, 10.0, 0.0).err().expect("zero length is rejected");

    assert_eq!(error.to_string(), "frameShiftMs and frameLengthMs must be positive");
}
