use tiro_dsp::prosody::frame_window::FrameWindow;

#[test]
fn builds_a_symmetric_gaussian_window_peaking_at_the_centre() {
    let window = FrameWindow::gaussian(9);

    assert_eq!(window.get_coefficient_at(4), 1.0);
    assert_eq!(window.get_coefficient_at(0), window.get_coefficient_at(8));
    assert_eq!(window.get_coefficient_at(3), window.get_coefficient_at(5));
    assert!(window.get_coefficient_at(0) > 0.0);
    assert!(window.get_coefficient_at(0) < 1.0);
}

#[test]
fn builds_a_single_sample_gaussian_window_as_one() {
    let window = FrameWindow::gaussian(1);

    assert_eq!(window.get_coefficient_at(0), 1.0);
}

#[test]
fn builds_a_hamming_window_with_0_08_endpoints() {
    let window = FrameWindow::hamming(5);

    assert!((window.get_coefficient_at(0) - 0.08).abs() < 1e-12);
    assert!((window.get_coefficient_at(2) - 1.0).abs() < 1e-12);
    assert!((window.get_coefficient_at(4) - 0.08).abs() < 1e-12);
}

#[test]
fn builds_a_single_sample_hamming_window_as_one() {
    let window = FrameWindow::hamming(1);

    assert_eq!(window.get_coefficient_at(0), 1.0);
}
