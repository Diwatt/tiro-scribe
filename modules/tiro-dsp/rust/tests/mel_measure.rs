use std::fs;
use std::path::PathBuf;

use kaldi_fbank::{CenterPadMode, FbankOptions, MelBanks, WindowType};
use serde_json::Value;
use tiro_dsp::mel::kaldi_mel_filter_bank::KaldiMelFilterBank;
use tiro_dsp::mel::nemo_log_mel_spectrogram::NemoLogMelSpectrogram;
use tiro_dsp::{TiroDsp, TiroDspException};

fn fixture_path(relative: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(relative)
}

fn read_json(relative: &str) -> Value {
    let content = fs::read_to_string(fixture_path(relative)).expect("fixture readable");

    serde_json::from_str(&content).expect("fixture is valid json")
}

fn read_f32_array(value: &Value) -> Vec<f32> {
    value
        .as_array()
        .expect("array")
        .iter()
        .map(|entry| entry.as_f64().expect("number") as f32)
        .collect()
}

fn pcm16_to_bytes(samples: &[i16]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 2);
    for sample in samples {
        bytes.extend_from_slice(&sample.to_le_bytes());
    }

    bytes
}

fn pcm16_to_floats(samples: &[i16]) -> Vec<f32> {
    samples
        .iter()
        .map(|sample| (*sample as f64 * (1.0 / 32768.0)) as f32)
        .collect()
}

fn max_abs_diff(left: &[f32], right: &[f32]) -> f32 {
    assert_eq!(left.len(), right.len(), "comparable lengths");
    left.iter()
        .zip(right.iter())
        .map(|(a, b)| (a - b).abs())
        .fold(0.0_f32, f32::max)
}

fn sinusoid_pcm16(frequency_hz: f64, amplitude: f64, sample_count: usize, sample_rate_hz: f64) -> Vec<i16> {
    (0..sample_count)
        .map(|index| {
            let phase = 2.0 * std::f64::consts::PI * frequency_hz * index as f64 / sample_rate_hz;
            (amplitude * phase.sin()).round() as i16
        })
        .collect()
}

fn nemo_filter_options(num_mel_bins: usize) -> FbankOptions {
    let mut options = FbankOptions::default();
    options.frame_opts.samp_freq = 16000.0;
    options.frame_opts.frame_shift_ms = 10.0;
    options.frame_opts.frame_length_ms = 25.0;
    options.frame_opts.dither = 0.0;
    options.frame_opts.preemph_coeff = 0.97;
    options.frame_opts.remove_dc_offset = false;
    options.frame_opts.window_type = WindowType::Hanning;
    options.frame_opts.round_to_power_of_two = true;
    options.frame_opts.snip_edges = true;
    options.frame_opts.center = true;
    options.frame_opts.center_pad_mode = CenterPadMode::Constant;
    options.mel_opts.num_bins = num_mel_bins as i32;
    options.mel_opts.low_freq = 0.0;
    options.mel_opts.high_freq = 0.0;
    options.mel_opts.is_librosa = true;
    options.mel_opts.norm = "slaney".to_string();
    options.mel_opts.use_slaney_mel_scale = true;
    options.use_energy = false;
    options.use_log_fbank = false;
    options.use_power = true;

    options
}

fn lcg_signal(seed: i64, count: usize, modulus: i64, multiplier: i64) -> Vec<f32> {
    let mut state = seed;
    let mut samples = Vec::with_capacity(count);
    for _ in 0..count {
        state = (state * multiplier) % modulus;
        samples.push(((state as f64 / (modulus - 1) as f64) * 2.0 - 1.0) as f32);
    }

    samples
}

#[test]
fn kaldi_mel_filter_bank_matches_the_reference_frame_golden() {
    let golden = read_json("tests/fixtures/kaldi_fbank_golden.json");
    let signal = golden["signal"].clone();
    let pcm16 = sinusoid_pcm16(
        signal["frequencyHz"].as_f64().unwrap(),
        signal["amplitude"].as_f64().unwrap(),
        signal["sampleCount"].as_u64().unwrap() as usize,
        golden["sampleRate"].as_f64().unwrap(),
    );
    let expected = read_f32_array(&golden["expected"]);
    let mut filter_bank = KaldiMelFilterBank::new(
        golden["sampleRate"].as_f64().unwrap() as f32,
        golden["numMelBins"].as_u64().unwrap() as usize,
        golden["frameShiftMs"].as_f64().unwrap() as f32,
        golden["frameLengthMs"].as_f64().unwrap() as f32,
    )
    .expect("filter bank geometry");

    let features = filter_bank.extract(&pcm16_to_floats(&pcm16));

    assert_eq!(features.len(), expected.len());
    // realfft vs kissfft f32 rounding drifts up to ~5e-4 on near-silence bins.
    assert!(max_abs_diff(&features, &expected) < 1e-3);
}

#[test]
fn mel_geometry_rejects_invalid_options() {
    assert!(KaldiMelFilterBank::new(16000.0, 2, 10.0, 25.0).is_err());
    assert!(KaldiMelFilterBank::new(16000.0, 80, 0.0, 25.0).is_err());
    assert!(KaldiMelFilterBank::new(16000.0, 80, 10.0, 0.05).is_err());
    assert!(KaldiMelFilterBank::new(16000.0, usize::MAX, 10.0, 25.0).is_err());
    assert!(NemoLogMelSpectrogram::new(16000.0, 2, 10.0, 25.0, 0.97).is_err());
}

#[test]
fn kaldi_mel_filter_bank_requires_one_full_window() {
    let mut filter_bank = KaldiMelFilterBank::new(16000.0, 80, 10.0, 25.0).expect("filter bank geometry");

    let short = filter_bank.extract(&vec![0.1_f32; 399]);
    let exact = filter_bank.extract(&vec![0.1_f32; 400]);

    assert!(short.is_empty());
    assert_eq!(exact.len(), 80);
    assert!(exact.iter().all(|value| value.is_finite()));
}

#[test]
fn kaldi_mel_filter_bank_floors_silence_and_constant_frames_at_epsilon() {
    let mut filter_bank = KaldiMelFilterBank::new(16000.0, 80, 10.0, 25.0).expect("filter bank geometry");

    let silence = filter_bank.extract(&vec![0.0_f32; 16000]);
    let constant = filter_bank.extract(&vec![0.5_f32; 16000]);

    assert_eq!(silence.len(), 98 * 80);
    assert_eq!(constant.len(), 98 * 80);
    let floor = f32::EPSILON.ln();
    assert!(max_abs_diff(&silence, &vec![floor; silence.len()]) < 1e-6);
    assert!(max_abs_diff(&constant, &vec![floor; constant.len()]) < 1e-6);
}

#[test]
fn kaldi_mel_filter_bank_produces_finite_energy_for_noise() {
    let mut filter_bank = KaldiMelFilterBank::new(16000.0, 80, 10.0, 25.0).expect("filter bank geometry");
    let noise = lcg_signal(12345, 16000, 2147483647, 48271);

    let features = filter_bank.extract(&noise);

    assert_eq!(features.len(), 98 * 80);
    assert!(features.iter().all(|value| value.is_finite()));
}

#[test]
fn librosa_slaney_filter_bank_matches_the_golden_matrices() {
    for fixture in [
        "../../../tests/InferenceModel/Asr/fixtures/asr_mel_filters.json",
        "../../../tests/InferenceModel/Parakeet/fixtures/parakeet_mel_filters.json",
    ] {
        let golden = read_json(fixture);
        let rows = golden["rows"].as_u64().unwrap() as usize;
        let cols = golden["cols"].as_u64().unwrap() as usize;
        let expected: Vec<f32> = golden["data"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|row| read_f32_array(row))
            .collect();
        let options = nemo_filter_options(rows);
        let banks = MelBanks::new(&options.mel_opts, &options.frame_opts, 1.0);

        let matrix = banks.get_matrix();

        assert_eq!(matrix.len(), rows * cols);
        assert!(max_abs_diff(&matrix, &expected) < 1e-6, "{fixture}");
    }
}

#[test]
fn log_mel_raw_and_normalized_frames_match_the_golden() {
    for fixture in [
        "../../../tests/InferenceModel/Asr/fixtures/asr_mel_golden.json",
        "../../../tests/InferenceModel/Parakeet/fixtures/parakeet_mel_golden.json",
    ] {
        let golden = read_json(fixture);
        let lcg = &golden["signalLcg"];
        let samples = lcg_signal(
            lcg["seed"].as_i64().unwrap(),
            lcg["count"].as_u64().unwrap() as usize,
            lcg["m"].as_i64().unwrap(),
            lcg["a"].as_i64().unwrap(),
        );
        let num_bins = golden["numMels"].as_u64().unwrap() as usize;
        let features_length = golden["featuresLength"].as_u64().unwrap() as usize;
        let mut log_mel = NemoLogMelSpectrogram::new(16000.0, num_bins, 10.0, 25.0, 0.97).expect("log-mel geometry");

        let raw = log_mel.extract_unnormalized(&samples);
        let normalized = log_mel.extract(&samples);

        assert_eq!(raw.len(), features_length * num_bins);
        assert_eq!(normalized.len(), features_length * num_bins);
        for frame in [0usize, 50usize] {
            let expected_raw = read_f32_array(&golden["melRaw"][frame.to_string()]);
            let expected_normalized = read_f32_array(&golden["melNormalized"][frame.to_string()]);
            let row = &raw[frame * num_bins..(frame + 1) * num_bins];
            let normalized_row = &normalized[frame * num_bins..(frame + 1) * num_bins];
            assert!(max_abs_diff(row, &expected_raw) < 1e-4, "{fixture} raw frame {frame}");
            assert!(
                max_abs_diff(normalized_row, &expected_normalized) < 1e-4,
                "{fixture} normalized frame {frame}"
            );
        }
    }
}

#[test]
fn log_mel_counts_whole_hops_and_skips_normalization_for_one_frame() {
    let mut log_mel = NemoLogMelSpectrogram::new(16000.0, 128, 10.0, 25.0, 0.97).expect("log-mel geometry");

    let short = log_mel.extract(&vec![0.1_f32; 159]);
    let one_frame = log_mel.extract_unnormalized(&vec![0.1_f32; 160]);
    let one_frame_normalized = log_mel.extract(&vec![0.1_f32; 160]);

    assert!(short.is_empty());
    assert_eq!(one_frame.len(), 128);
    assert_eq!(one_frame_normalized, one_frame);
}

#[test]
fn uniffi_mel_functions_return_little_endian_frames() {
    let pcm16 = sinusoid_pcm16(440.0, 10000.0, 1600, 16000.0);
    let bytes = pcm16_to_bytes(&pcm16);

    let dsp = TiroDsp::new();
    let filter_bank = dsp.compute_mel_filter_bank(bytes.clone(), 16000, 80, 10.0, 25.0).expect("filter bank");
    let log_mel = dsp.compute_log_mel_spectrogram(bytes, 16000, 128, 10.0, 25.0, 0.97).expect("log-mel");

    assert_eq!(filter_bank.num_frames, 1 + (1600 - 400) / 160);
    assert_eq!(filter_bank.num_mel_bins, 80);
    assert_eq!(
        filter_bank.data_f32_le.len() as u32,
        filter_bank.num_frames * filter_bank.num_mel_bins * 4
    );
    assert_eq!(log_mel.num_frames, 10);
    assert_eq!(log_mel.num_mel_bins, 128);
    assert_eq!(log_mel.data_f32_le.len() as u32, log_mel.num_frames * log_mel.num_mel_bins * 4);
    for chunk in log_mel.data_f32_le.chunks_exact(4) {
        let value = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        assert!(value.is_finite());
    }
}

#[test]
fn uniffi_mel_functions_reject_invalid_input() {
    let dsp = TiroDsp::new();
    let valid = pcm16_to_bytes(&[1000_i16; 400]);

    assert!(matches!(
        dsp.compute_mel_filter_bank(Vec::new(), 16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(vec![0, 1, 2], 16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 0, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), -16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, 2, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, -1, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, 80, 0.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_log_mel_spectrogram(valid, 16000, 128, 10.0, 25.0, 1.5),
        Err(TiroDspException::InvalidInput { .. })
    ));
}
