mod test_fixture;

use tiro_dsp::mel::asr_mel_input_extractor::AsrMelInputExtractor;
use tiro_dsp::mel::nemo_log_mel_spectrogram::NemoLogMelSpectrogram;
use test_fixture::TestFixture;

const PARAKET_MEL_GOLDEN: &str = "../../../tests/InferenceModel/Parakeet/fixtures/parakeet_mel_golden.json";

fn golden_signal(golden: &serde_json::Value) -> Vec<f32> {
    let lcg = &golden["signalLcg"];
    TestFixture::generate_lcg_signal(
        lcg["seed"].as_i64().expect("seed"),
        lcg["count"].as_u64().expect("count") as usize,
        lcg["m"].as_i64().expect("modulus"),
        lcg["a"].as_i64().expect("multiplier"),
    )
}

#[test]
fn creates_the_extractor_with_the_frozen_geometry() {
    let golden = TestFixture::read_json(PARAKET_MEL_GOLDEN);
    let samples = golden_signal(&golden);
    let mut extractor = AsrMelInputExtractor::new().expect("extractor");

    let mel_input = extractor.extract(&samples).expect("mel input");

    assert_eq!(mel_input.get_real_frames(), 100);
}

#[test]
fn normalizes_the_golden_real_frames_then_zero_pads_to_2800_frames() {
    let golden = TestFixture::read_json(PARAKET_MEL_GOLDEN);
    let samples = golden_signal(&golden);
    let num_bins = golden["numMels"].as_u64().expect("numMels") as usize;
    let feature_length = golden["featuresLength"].as_u64().expect("featuresLength") as usize;
    let mut extractor = AsrMelInputExtractor::new().expect("extractor");

    let mel_input = extractor.extract(&samples).expect("mel input");

    assert_eq!(mel_input.get_real_frames(), feature_length);
    let values = mel_input.get_values();
    assert_eq!(values.len(), 2800 * num_bins);
    for frame in [0usize, 50usize] {
        let expected = TestFixture::read_f32_array(&golden["melNormalized"][frame.to_string()]);
        let row = &values[frame * num_bins..(frame + 1) * num_bins];
        assert!(
            TestFixture::get_max_abs_diff_of(row, &expected) < 1e-4,
            "normalized frame {frame}"
        );
    }
    let expected_padding = TestFixture::read_f32_array(&golden["melNormalized"][feature_length.to_string()]);
    assert!(expected_padding.iter().all(|value| *value == 0.0));
    assert!(values[feature_length * num_bins..].iter().all(|value| *value == 0.0));
}

#[test]
fn refuses_normalizing_over_the_padding_frames() {
    let golden = TestFixture::read_json(PARAKET_MEL_GOLDEN);
    let samples = golden_signal(&golden);
    let num_bins = golden["numMels"].as_u64().expect("numMels") as usize;
    let feature_length = golden["featuresLength"].as_u64().expect("featuresLength") as usize;
    let mut log_mel = NemoLogMelSpectrogram::new(16000.0, num_bins, 10.0, 25.0, 0.97).expect("log-mel geometry");
    let raw = log_mel.extract_unnormalized(&samples);
    let variant_b = normalize_over_frames(&raw, feature_length, num_bins, 2800);
    let mut extractor = AsrMelInputExtractor::new().expect("extractor");

    let mel_input = extractor.extract(&samples).expect("mel input");

    let max_diff = TestFixture::get_max_abs_diff_of(mel_input.get_values(), &variant_b);
    assert!(max_diff > 1.0, "variant B must not match, max diff {max_diff}");
}

#[test]
fn truncates_a_take_longer_than_the_frozen_input() {
    let samples = TestFixture::generate_lcg_signal(42, 480_000, 2_147_483_647, 48_271);
    let mut extractor = AsrMelInputExtractor::new().expect("extractor");

    let mel_input = extractor.extract(&samples).expect("mel input");

    assert_eq!(mel_input.get_real_frames(), 2800);
    let last_frame = &mel_input.get_values()[2799 * 128..];
    assert!(last_frame.iter().any(|value| *value != 0.0));
}

#[test]
fn returns_an_empty_mel_input_below_one_hop() {
    let samples = vec![0.1_f32; 80];
    let mut extractor = AsrMelInputExtractor::new().expect("extractor");

    let mel_input = extractor.extract(&samples).expect("mel input");

    assert_eq!(mel_input.get_real_frames(), 0);
    assert!(mel_input.get_values().iter().all(|value| *value == 0.0));
}

fn normalize_over_frames(raw: &[f32], nb_real_frames: usize, num_bins: usize, nb_frames: usize) -> Vec<f32> {
    let mut values = vec![0.0_f32; nb_frames * num_bins];
    values[..nb_real_frames * num_bins].copy_from_slice(&raw[..nb_real_frames * num_bins]);
    for band in 0..num_bins {
        let mean = (0..nb_frames).map(|frame| f64::from(values[frame * num_bins + band])).sum::<f64>()
            / nb_frames as f64;
        let variance = (0..nb_frames)
            .map(|frame| {
                let centered = f64::from(values[frame * num_bins + band]) - mean;
                centered * centered
            })
            .sum::<f64>()
            / (nb_frames - 1) as f64;
        let scale = variance.sqrt() + 1e-5;
        for frame in 0..nb_frames {
            let index = frame * num_bins + band;
            values[index] = ((f64::from(values[index]) - mean) / scale) as f32;
        }
    }

    values
}
