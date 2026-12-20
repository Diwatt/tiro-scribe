use tiro_dsp::prosody::frame_geometry::FrameGeometry;

#[test]
fn computes_frame_and_hop_samples_from_milliseconds() {
    let geometry = FrameGeometry::from_milliseconds(16000.0, 50.0, 5.0);

    assert_eq!(geometry.get_frame_samples(), 800);
    assert_eq!(geometry.get_hop_samples(), 80);
}

#[test]
fn rounds_fractional_sample_counts() {
    let geometry = FrameGeometry::from_milliseconds(16000.0, 25.0, 10.0);

    assert_eq!(geometry.get_frame_samples(), 400);
    assert_eq!(geometry.get_hop_samples(), 160);
}

#[test]
fn counts_whole_frames_in_a_signal() {
    let geometry = FrameGeometry::from_milliseconds(16000.0, 25.0, 10.0);

    assert_eq!(geometry.get_nb_frames_of(1600), Some(8));
    assert_eq!(geometry.get_nb_frames_of(400), Some(1));
}

#[test]
fn returns_none_for_a_signal_shorter_than_one_frame() {
    let geometry = FrameGeometry::from_milliseconds(16000.0, 25.0, 10.0);

    assert_eq!(geometry.get_nb_frames_of(399), None);
}

#[test]
fn returns_none_when_the_hop_is_zero() {
    let geometry = FrameGeometry::from_milliseconds(16000.0, 20.0, 0.0);

    assert_eq!(geometry.get_hop_samples(), 0);
    assert_eq!(geometry.get_nb_frames_of(1600), None);
}
