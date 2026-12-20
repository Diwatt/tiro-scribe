mod test_fixture;

use tiro_dsp::mel::mel_frame_extractor::MelFrameExtractor;
use test_fixture::TestFixture;

#[test]
fn exposes_the_frame_geometry_and_bin_count() {
    let extractor =
        MelFrameExtractor::new(TestFixture::build_valid_fbank_options()).expect("valid options");

    assert_eq!(extractor.get_window_samples(), 400);
    assert_eq!(extractor.get_hop_samples(), 160);
    assert_eq!(extractor.get_num_bins(), 80);
}

#[test]
fn rejects_a_zero_frame_shift() {
    let mut options = TestFixture::build_valid_fbank_options();
    options.frame_opts.frame_shift_ms = 0.0;

    let error = MelFrameExtractor::new(options).err().expect("zero shift is rejected");

    assert_eq!(error, "frame geometry yields an empty window or hop");
}

#[test]
fn rejects_a_zero_frame_length() {
    let mut options = TestFixture::build_valid_fbank_options();
    options.frame_opts.frame_length_ms = 0.0;

    let error = MelFrameExtractor::new(options).err().expect("zero length is rejected");

    assert_eq!(error, "frame geometry yields an empty window or hop");
}

#[test]
fn rejects_fewer_than_three_mel_bins() {
    let mut options = TestFixture::build_valid_fbank_options();
    options.mel_opts.num_bins = 2;

    let error = MelFrameExtractor::new(options).err().expect("two bins are rejected");

    assert_eq!(error, "numMelBins must be at least 3");
}

#[test]
fn rejects_an_fft_size_below_four() {
    let mut options = TestFixture::build_valid_fbank_options();
    options.frame_opts.samp_freq = 1000.0;
    options.frame_opts.frame_length_ms = 1.0;
    options.frame_opts.frame_shift_ms = 1.0;
    options.frame_opts.round_to_power_of_two = false;

    let error = MelFrameExtractor::new(options).err().expect("tiny fft size is rejected");

    assert_eq!(error, "frame geometry yields an fft size below 4");
}

#[test]
fn rejects_a_mel_filter_bank_geometry_that_panics_upstream() {
    let mut options = TestFixture::build_valid_fbank_options();
    options.mel_opts.low_freq = 20000.0;

    let error = MelFrameExtractor::new(options)
        .err()
        .expect("invalid mel frequencies are rejected");

    assert_eq!(error, "mel filter bank geometry is invalid");
}

#[test]
fn extracts_finite_frames_for_a_valid_signal() {
    let mut extractor =
        MelFrameExtractor::new(TestFixture::build_valid_fbank_options()).expect("valid options");

    let features = extractor.extract_frames(&[0.1_f32; 1600], 4);

    assert_eq!(features.len(), 4 * 80);
    assert!(features.iter().all(|value| value.is_finite()));
}

#[test]
fn extracts_nothing_for_zero_frames() {
    let mut extractor =
        MelFrameExtractor::new(TestFixture::build_valid_fbank_options()).expect("valid options");

    let features = extractor.extract_frames(&[0.1_f32; 1600], 0);

    assert!(features.is_empty());
}

#[test]
fn extracts_nothing_for_empty_samples() {
    let mut extractor =
        MelFrameExtractor::new(TestFixture::build_valid_fbank_options()).expect("valid options");

    let features = extractor.extract_frames(&[], 2);

    assert!(features.is_empty());
}
