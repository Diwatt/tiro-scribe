use tiro_dsp::whisper::waveform_gain::WaveformGain;

#[test]
fn exposes_the_mean_and_the_factor() {
    let gain = WaveformGain::new(0.25, 2.0);

    assert_eq!(gain.get_mean(), 0.25);
    assert_eq!(gain.get_factor(), 2.0);
}

#[test]
fn applies_the_centered_gain_to_a_sample() {
    let gain = WaveformGain::new(0.25, 2.0);

    assert_eq!(gain.apply_to(0.5), 0.5);
    assert_eq!(gain.apply_to(0.25), 0.0);
}
