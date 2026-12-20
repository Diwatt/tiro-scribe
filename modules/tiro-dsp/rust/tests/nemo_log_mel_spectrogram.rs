mod test_fixture;

use kaldi_fbank::MelBanks;
use tiro_dsp::mel::nemo_log_mel_spectrogram::NemoLogMelSpectrogram;
use test_fixture::TestFixture;

#[test]
fn slaney_filter_bank_matches_the_golden_matrices() {
    for fixture in [
        "../../../tests/InferenceModel/Asr/fixtures/asr_mel_filters.json",
        "../../../tests/InferenceModel/Parakeet/fixtures/parakeet_mel_filters.json",
    ] {
        let golden = TestFixture::read_json(fixture);
        let rows = golden["rows"].as_u64().unwrap() as usize;
        let cols = golden["cols"].as_u64().unwrap() as usize;
        let expected: Vec<f32> = golden["data"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|row| TestFixture::read_f32_array(row))
            .collect();
        let options = TestFixture::build_nemo_filter_options(rows);
        let banks = MelBanks::new(&options.mel_opts, &options.frame_opts, 1.0);

        let matrix = banks.get_matrix();

        assert_eq!(matrix.len(), rows * cols);
        assert!(TestFixture::get_max_abs_diff_of(&matrix, &expected) < 1e-6, "{fixture}");
    }
}

#[test]
fn log_mel_raw_and_normalized_frames_match_the_golden() {
    for fixture in [
        "../../../tests/InferenceModel/Asr/fixtures/asr_mel_golden.json",
        "../../../tests/InferenceModel/Parakeet/fixtures/parakeet_mel_golden.json",
    ] {
        let golden = TestFixture::read_json(fixture);
        let lcg = &golden["signalLcg"];
        let samples = TestFixture::generate_lcg_signal(
            lcg["seed"].as_i64().unwrap(),
            lcg["count"].as_u64().unwrap() as usize,
            lcg["m"].as_i64().unwrap(),
            lcg["a"].as_i64().unwrap(),
        );
        let num_bins = golden["numMels"].as_u64().unwrap() as usize;
        let features_length = golden["featuresLength"].as_u64().unwrap() as usize;
        let mut log_mel =
            NemoLogMelSpectrogram::new(16000.0, num_bins, 10.0, 25.0, 0.97).expect("log-mel geometry");

        let raw = log_mel.extract_unnormalized(&samples);
        let normalized = log_mel.extract(&samples);

        assert_eq!(raw.len(), features_length * num_bins);
        assert_eq!(normalized.len(), features_length * num_bins);
        for frame in [0usize, 50usize] {
            let expected_raw = TestFixture::read_f32_array(&golden["melRaw"][frame.to_string()]);
            let expected_normalized =
                TestFixture::read_f32_array(&golden["melNormalized"][frame.to_string()]);
            let row = &raw[frame * num_bins..(frame + 1) * num_bins];
            let normalized_row = &normalized[frame * num_bins..(frame + 1) * num_bins];
            assert!(TestFixture::get_max_abs_diff_of(row, &expected_raw) < 1e-4, "{fixture} raw frame {frame}");
            assert!(
                TestFixture::get_max_abs_diff_of(normalized_row, &expected_normalized) < 1e-4,
                "{fixture} normalized frame {frame}"
            );
        }
    }
}

#[test]
fn rejects_fewer_than_three_mel_bins() {
    let error = NemoLogMelSpectrogram::new(16000.0, 2, 10.0, 25.0, 0.97)
        .err()
        .expect("two bins are rejected");

    assert_eq!(error, "numMelBins must be at least 3");
}

#[test]
fn rejects_a_num_mel_bins_above_i32() {
    let error = NemoLogMelSpectrogram::new(16000.0, usize::MAX, 10.0, 25.0, 0.97)
        .err()
        .expect("oversized bin count is rejected");

    assert_eq!(error, "numMelBins is too large");
}

#[test]
fn counts_whole_hops_and_skips_normalization_for_one_frame() {
    let mut log_mel =
        NemoLogMelSpectrogram::new(16000.0, 128, 10.0, 25.0, 0.97).expect("log-mel geometry");

    let short = log_mel.extract(&vec![0.1_f32; 159]);
    let one_frame = log_mel.extract_unnormalized(&vec![0.1_f32; 160]);
    let one_frame_normalized = log_mel.extract(&vec![0.1_f32; 160]);

    assert!(short.is_empty());
    assert_eq!(one_frame.len(), 128);
    assert_eq!(one_frame_normalized, one_frame);
}
