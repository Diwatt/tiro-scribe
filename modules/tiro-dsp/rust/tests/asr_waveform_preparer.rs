mod test_fixture;

use std::time::Instant;

use serde_json::Value;
use test_fixture::TestFixture;
use tiro_dsp::whisper::asr_waveform_preparer::AsrWaveformPreparer;
use tiro_dsp::TiroDspException;

const GOLDEN_PATH: &str = "tests/fixtures/asr_waveform_preparer_golden.json";
const FROZEN_SEGMENT_SAMPLES: usize = 480_000;

fn encode_f32_le(samples: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for sample in samples {
        bytes.extend_from_slice(&sample.to_le_bytes());
    }

    bytes
}

fn decode_f32_le(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
        .collect()
}

fn read_samples(value: &Value) -> Vec<f32> {
    value
        .as_array()
        .expect("array")
        .iter()
        .map(|entry| entry.as_f64().expect("number") as f32)
        .collect()
}

#[test]
fn matches_the_typescript_conditioner_on_the_golden_cases() {
    let fixture = TestFixture::read_json(GOLDEN_PATH);
    let cases = fixture["cases"].as_array().expect("cases");
    assert!(!cases.is_empty());
    let mut max_gap = 0.0_f32;
    for case in cases {
        let name = case["name"].as_str().expect("name");
        let target = case["targetSampleCount"].as_u64().expect("target") as i64;
        let input = read_samples(&case["samples"]);
        let expected = read_samples(&case["expected"]);
        let preparer = AsrWaveformPreparer::new(target).expect("valid target");

        let prepared = preparer
            .prepare(&encode_f32_le(&input))
            .unwrap_or_else(|error| panic!("{name}: {error}"));
        let actual = decode_f32_le(&prepared);

        assert_eq!(actual.len(), expected.len(), "{name}: output length");
        for (index, (left, right)) in actual.iter().zip(expected.iter()).enumerate() {
            let gap = (left - right).abs();
            max_gap = max_gap.max(gap);
            assert!(gap < 1e-6, "{name}: sample {index} gap {gap} ({left} vs {right})");
        }
    }
    println!("[asr-waveform-preparer] golden cases vs TS: max |delta| = {max_gap:.3e}");
}

#[test]
fn pads_a_short_take_with_zeros_up_to_the_frozen_segment() {
    let input: Vec<f32> = (0..1_000).map(|index| (index as f32 / 1_000.0) * 0.05).collect();
    let preparer = AsrWaveformPreparer::new(FROZEN_SEGMENT_SAMPLES as i64).expect("valid target");

    let prepared = preparer.prepare(&encode_f32_le(&input)).expect("prepared");
    let samples = decode_f32_le(&prepared);

    assert_eq!(prepared.len(), FROZEN_SEGMENT_SAMPLES * 4);
    assert_eq!(samples.len(), FROZEN_SEGMENT_SAMPLES);
    assert!(samples[1_000..].iter().all(|sample| *sample == 0.0));
    assert!(samples[..1_000].iter().any(|sample| *sample != 0.0));
}

#[test]
fn truncates_a_take_longer_than_the_frozen_segment() {
    let input = vec![0.01_f32; FROZEN_SEGMENT_SAMPLES + 500];
    let preparer = AsrWaveformPreparer::new(FROZEN_SEGMENT_SAMPLES as i64).expect("valid target");

    let prepared = preparer.prepare(&encode_f32_le(&input)).expect("prepared");

    assert_eq!(prepared.len(), FROZEN_SEGMENT_SAMPLES * 4);
}

#[test]
fn rejects_samples_outside_the_unit_range() {
    let preparer = AsrWaveformPreparer::new(16).expect("valid target");
    let mut loud = vec![0.0_f32; 8];
    loud[0] = 1.5;

    let error = preparer.prepare(&encode_f32_le(&loud)).err().expect("out of range rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(error.to_string(), "Whisper expects float samples within [-1, 1]");
}

#[test]
fn rejects_an_outlier_before_lifting_a_quiet_take() {
    let preparer = AsrWaveformPreparer::new(1024).expect("valid target");
    let mut quiet = vec![0.001_f32; 1024];
    quiet[0] = 1.5;

    let error = preparer.prepare(&encode_f32_le(&quiet)).err().expect("out of range rejected");

    assert_eq!(error.to_string(), "Whisper expects float samples within [-1, 1]");
}

#[test]
fn rejects_non_finite_samples() {
    let preparer = AsrWaveformPreparer::new(16).expect("valid target");
    let mut broken = vec![0.0_f32; 8];
    broken[3] = f32::NAN;

    let error = preparer.prepare(&encode_f32_le(&broken)).err().expect("nan rejected");

    assert_eq!(error.to_string(), "Whisper expects float samples within [-1, 1]");
}

#[test]
fn rejects_a_malformed_byte_length() {
    let preparer = AsrWaveformPreparer::new(16).expect("valid target");

    let error = preparer.prepare(&[0, 1, 2]).err().expect("malformed rejected");

    assert_eq!(error.to_string(), "samples must be a little-endian float32 byte buffer");
}

#[test]
fn rejects_a_non_positive_target() {
    let zero = AsrWaveformPreparer::new(0).err().expect("zero rejected");
    let negative = AsrWaveformPreparer::new(-4).err().expect("negative rejected");

    assert_eq!(zero.to_string(), "targetSampleCount must be positive");
    assert_eq!(negative.to_string(), "targetSampleCount must be positive");
}

#[test]
fn prints_the_average_prepare_time_of_a_thirty_second_take() {
    let input: Vec<f32> = (0..FROZEN_SEGMENT_SAMPLES)
        .map(|index| (2.0 * std::f64::consts::PI * 220.0 * index as f64 / 16_000.0).sin() as f32 * 0.025)
        .collect();
    let bytes = encode_f32_le(&input);
    let preparer = AsrWaveformPreparer::new(FROZEN_SEGMENT_SAMPLES as i64).expect("valid target");
    let nb_iterations = if cfg!(debug_assertions) { 1 } else { 10 };
    let started_at = Instant::now();
    for _ in 0..nb_iterations {
        let _ = preparer.prepare(&bytes).expect("prepared");
    }
    let average_ms = started_at.elapsed().as_secs_f64() * 1000.0 / nb_iterations as f64;
    println!("[asr-waveform-preparer] average prepare time (30 s take): {average_ms:.3} ms ({nb_iterations} iterations)");
    if !cfg!(debug_assertions) {
        assert!(average_ms < 20.0, "prepare time {average_ms} ms exceeds the 20 ms budget");
    }
}
