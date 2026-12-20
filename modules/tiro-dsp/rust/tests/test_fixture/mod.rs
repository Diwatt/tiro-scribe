#![allow(dead_code)]

pub mod next_token_vector_fixture;

use std::fs;
use std::path::PathBuf;

use kaldi_fbank::{CenterPadMode, FbankOptions, WindowType};
use serde_json::Value;

/// Builds the signals, options and golden fixtures shared by the integration tests.
pub struct TestFixture;

impl TestFixture {
    pub fn get_path_of(relative: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(relative)
    }

    pub fn read_json(relative: &str) -> Value {
        let content = fs::read_to_string(Self::get_path_of(relative)).expect("fixture readable");

        serde_json::from_str(&content).expect("fixture is valid json")
    }

    pub fn read_f32_array(value: &Value) -> Vec<f32> {
        value
            .as_array()
            .expect("array")
            .iter()
            .map(|entry| entry.as_f64().expect("number") as f32)
            .collect()
    }

    pub fn get_max_abs_diff_of(left: &[f32], right: &[f32]) -> f32 {
        assert_eq!(left.len(), right.len(), "comparable lengths");
        left.iter()
            .zip(right.iter())
            .map(|(a, b)| (a - b).abs())
            .fold(0.0_f32, f32::max)
    }

    pub fn generate_lcg_signal(seed: i64, count: usize, modulus: i64, multiplier: i64) -> Vec<f32> {
        let mut state = seed;
        let mut samples = Vec::with_capacity(count);
        for _ in 0..count {
            state = (state * multiplier) % modulus;
            samples.push(((state as f64 / (modulus - 1) as f64) * 2.0 - 1.0) as f32);
        }

        samples
    }

    pub fn synthesize_sinusoid_pcm16(
        frequency_hz: f64,
        amplitude: f64,
        sample_count: usize,
        sample_rate_hz: f64,
    ) -> Vec<i16> {
        (0..sample_count)
            .map(|index| {
                let phase = 2.0 * std::f64::consts::PI * frequency_hz * index as f64 / sample_rate_hz;
                (amplitude * phase.sin()).round() as i16
            })
            .collect()
    }

    pub fn synthesize_harmonic(seconds: f64, sample_rate_hz: f64) -> Vec<f32> {
        let nb_samples = (seconds * sample_rate_hz) as usize;

        (0..nb_samples)
            .map(|index| {
                let time = index as f64 / sample_rate_hz;
                let value = (2.0 * std::f64::consts::PI * 220.0 * time).sin()
                    + 0.5 * (2.0 * std::f64::consts::PI * 440.0 * time).sin();
                (value / 1.5) as f32
            })
            .collect()
    }

    pub fn encode_pcm16_bytes(samples: &[i16]) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(samples.len() * 2);
        for sample in samples {
            bytes.extend_from_slice(&sample.to_le_bytes());
        }

        bytes
    }

    pub fn encode_f32_bytes(samples: &[f32]) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(samples.len() * 4);
        for sample in samples {
            bytes.extend_from_slice(&sample.to_le_bytes());
        }

        bytes
    }

    pub fn decode_f32_bytes(bytes: &[u8]) -> Vec<f64> {
        bytes
            .chunks_exact(4)
            .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]) as f64)
            .collect()
    }

    pub fn pcm16_to_floats(samples: &[i16]) -> Vec<f32> {
        samples
            .iter()
            .map(|sample| (*sample as f64 * (1.0 / 32768.0)) as f32)
            .collect()
    }

    pub fn build_valid_fbank_options() -> FbankOptions {
        let mut options = FbankOptions::default();
        options.frame_opts.samp_freq = 16000.0;
        options.frame_opts.frame_shift_ms = 10.0;
        options.frame_opts.frame_length_ms = 25.0;
        options.frame_opts.dither = 0.0;
        options.mel_opts.num_bins = 80;

        options
    }

    pub fn build_nemo_filter_options(num_mel_bins: usize) -> FbankOptions {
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
}
