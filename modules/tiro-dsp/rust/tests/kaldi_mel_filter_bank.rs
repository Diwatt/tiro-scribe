mod test_fixture;

use tiro_dsp::mel::kaldi_mel_filter_bank::KaldiMelFilterBank;
use test_fixture::TestFixture;

#[test]
fn matches_the_reference_frame_golden() {
    let golden = TestFixture::read_json("tests/fixtures/kaldi_fbank_golden.json");
    let signal = golden["signal"].clone();
    let pcm16 = TestFixture::synthesize_sinusoid_pcm16(
        signal["frequencyHz"].as_f64().unwrap(),
        signal["amplitude"].as_f64().unwrap(),
        signal["sampleCount"].as_u64().unwrap() as usize,
        golden["sampleRate"].as_f64().unwrap(),
    );
    let expected = TestFixture::read_f32_array(&golden["expected"]);
    let mut filter_bank = KaldiMelFilterBank::new(
        golden["sampleRate"].as_f64().unwrap() as f32,
        golden["numMelBins"].as_u64().unwrap() as usize,
        golden["frameShiftMs"].as_f64().unwrap() as f32,
        golden["frameLengthMs"].as_f64().unwrap() as f32,
    )
    .expect("filter bank geometry");

    let features = filter_bank.extract(&TestFixture::pcm16_to_floats(&pcm16));

    assert_eq!(features.len(), expected.len());
    // realfft vs kissfft f32 rounding drifts up to ~5e-4 on near-silence bins.
    assert!(TestFixture::get_max_abs_diff_of(&features, &expected) < 1e-3);
}

#[test]
fn rejects_fewer_than_three_mel_bins() {
    let error = KaldiMelFilterBank::new(16000.0, 2, 10.0, 25.0)
        .err()
        .expect("two bins are rejected");

    assert_eq!(error, "numMelBins must be at least 3");
}

#[test]
fn rejects_a_num_mel_bins_above_i32() {
    let error = KaldiMelFilterBank::new(16000.0, usize::MAX, 10.0, 25.0)
        .err()
        .expect("oversized bin count is rejected");

    assert_eq!(error, "numMelBins is too large");
}

#[test]
fn rejects_a_zero_frame_shift() {
    let error = KaldiMelFilterBank::new(16000.0, 80, 0.0, 25.0)
        .err()
        .expect("zero shift is rejected");

    assert_eq!(error, "frame geometry yields an empty window or hop");
}

#[test]
fn rejects_a_too_short_frame_length() {
    let error = KaldiMelFilterBank::new(16000.0, 80, 10.0, 0.05)
        .err()
        .expect("sub-sample frame length is rejected");

    assert_eq!(error, "frame geometry yields an empty window or hop");
}

#[test]
fn requires_one_full_window() {
    let mut filter_bank =
        KaldiMelFilterBank::new(16000.0, 80, 10.0, 25.0).expect("filter bank geometry");

    let short = filter_bank.extract(&[0.1_f32; 399]);
    let exact = filter_bank.extract(&[0.1_f32; 400]);

    assert!(short.is_empty());
    assert_eq!(exact.len(), 80);
    assert!(exact.iter().all(|value| value.is_finite()));
}

#[test]
fn floors_silence_and_constant_frames_at_epsilon() {
    let mut filter_bank =
        KaldiMelFilterBank::new(16000.0, 80, 10.0, 25.0).expect("filter bank geometry");

    let silence = filter_bank.extract(&[0.0_f32; 16000]);
    let constant = filter_bank.extract(&[0.5_f32; 16000]);

    assert_eq!(silence.len(), 98 * 80);
    assert_eq!(constant.len(), 98 * 80);
    let floor = f32::EPSILON.ln();
    assert!(TestFixture::get_max_abs_diff_of(&silence, &vec![floor; silence.len()]) < 1e-6);
    assert!(TestFixture::get_max_abs_diff_of(&constant, &vec![floor; constant.len()]) < 1e-6);
}

#[test]
fn produces_finite_energy_for_noise() {
    let mut filter_bank =
        KaldiMelFilterBank::new(16000.0, 80, 10.0, 25.0).expect("filter bank geometry");
    let noise = TestFixture::generate_lcg_signal(12345, 16000, 2147483647, 48271);

    let features = filter_bank.extract(&noise);

    assert_eq!(features.len(), 98 * 80);
    assert!(features.iter().all(|value| value.is_finite()));
}
