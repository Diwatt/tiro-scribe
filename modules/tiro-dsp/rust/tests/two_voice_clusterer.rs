mod test_fixture;

use std::time::Instant;

use test_fixture::TestFixture;
use tiro_dsp::diarize::two_voice_clusterer::TwoVoiceClusterer;
use tiro_dsp::diarize::voiceprint_matrix::VoiceprintMatrix;
use tiro_dsp::{TiroDsp, TiroDspException};

const GOLDEN_FIXTURE: &str = "tests/fixtures/two_voice_clusterer_golden.json";

fn encode_f64_values(values: &[f64]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(values.len() * 8);
    for value in values {
        bytes.extend_from_slice(&value.to_le_bytes());
    }

    bytes
}

fn matrix_of(vectors: &[Vec<f64>]) -> VoiceprintMatrix {
    let dimension = vectors[0].len();
    let values: Vec<f64> = vectors.iter().flatten().copied().collect();

    VoiceprintMatrix::from_little_endian(&encode_f64_values(&values), dimension as i64).expect("valid matrix")
}

fn cluster_sides_of(vectors: &[Vec<f64>]) -> Vec<u8> {
    let clusterer = TwoVoiceClusterer::new();

    clusterer.cluster_sides(&matrix_of(vectors))
}

fn generate_vectors(seed: u64, multiplier: u64, modulus: u64, nb_vectors: usize, dimension: usize) -> Vec<f64> {
    let mut state = seed;
    let mut values = Vec::with_capacity(nb_vectors * dimension);
    for vector_index in 0..nb_vectors {
        for dimension_index in 0..dimension {
            state = (state * multiplier) % modulus;
            let random = (state as f64 / (modulus - 1) as f64) * 2.0 - 1.0;
            let value = if dimension_index == 0 {
                let bias = if vector_index % 2 == 0 { 1.0 } else { -1.0 };
                random * 0.2 + bias
            } else {
                random * 0.2
            };
            values.push(value);
        }
    }

    values
}

#[test]
fn returns_empty_sides_below_two_vectors() {
    let clusterer = TwoVoiceClusterer::new();
    let empty = VoiceprintMatrix::from_little_endian(&[], 2).expect("empty matrix");

    assert_eq!(clusterer.cluster_sides(&empty), Vec::<u8>::new());
    assert_eq!(cluster_sides_of(&[vec![1.0, 0.0]]), vec![0]);
    assert_eq!(cluster_sides_of(&[vec![1.0, 0.0], vec![0.0, 1.0]]), vec![0, 1]);
}

#[test]
fn splits_three_vectors_like_the_typescript_reference() {
    let sides = cluster_sides_of(&[vec![0.0, 0.0], vec![1.0, 0.0], vec![0.0, 1.0]]);

    assert_eq!(sides, vec![0, 0, 1]);
}

#[test]
fn breaks_identical_vector_ties_like_the_typescript_reference() {
    assert_eq!(
        cluster_sides_of(&[vec![1.0, 0.0], vec![1.0, 0.0], vec![1.0, 0.0]]),
        vec![0, 0, 1]
    );
    assert_eq!(
        cluster_sides_of(&[vec![1.0, 0.0], vec![1.0, 0.0], vec![1.0, 0.0], vec![1.0, 0.0]]),
        vec![0, 0, 0, 1]
    );
}

#[test]
fn matches_the_typescript_reference_on_realistic_matrices() {
    let golden = TestFixture::read_json(GOLDEN_FIXTURE);
    let generator = &golden["generator"];
    let seed = generator["seed"].as_u64().expect("seed");
    let multiplier = generator["multiplier"].as_u64().expect("multiplier");
    let modulus = generator["modulus"].as_u64().expect("modulus");
    let cases = golden["cases"].as_array().expect("cases");

    for case in cases {
        let name = case["name"].as_str().expect("name");
        let nb_vectors = case["nbVectors"].as_u64().expect("nbVectors") as usize;
        let dimension = case["dimension"].as_u64().expect("dimension") as usize;
        let expected: Vec<u8> = case["sides"]
            .as_str()
            .expect("sides")
            .chars()
            .map(|character| character.to_digit(10).expect("0 or 1") as u8)
            .collect();
        let values = generate_vectors(seed, multiplier, modulus, nb_vectors, dimension);
        let matrix =
            VoiceprintMatrix::from_little_endian(&encode_f64_values(&values), dimension as i64).expect("matrix");
        let clusterer = TwoVoiceClusterer::new();

        let started_at = Instant::now();
        let sides = clusterer.cluster_sides(&matrix);
        let elapsed_ms = started_at.elapsed().as_secs_f64() * 1000.0;

        eprintln!("[two-voice] {name}: {nb_vectors}x{dimension} in {elapsed_ms:.1} ms");
        assert_eq!(sides, expected, "case {name}");
    }
}

#[test]
fn validates_the_voiceprint_payload() {
    let dsp = TiroDsp::new();
    let valid = encode_f64_values(&[1.0, 0.0]);

    assert!(matches!(
        dsp.split_voiceprints_in_two_voices(&valid, 0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.split_voiceprints_in_two_voices(&valid, -2),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.split_voiceprints_in_two_voices(&[0, 1, 2], 2),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.split_voiceprints_in_two_voices(&valid, 3),
        Err(TiroDspException::InvalidInput { .. })
    ));
    let nan = encode_f64_values(&[f64::NAN, 0.0]);
    assert!(matches!(
        dsp.split_voiceprints_in_two_voices(&nan, 2),
        Err(TiroDspException::InvalidInput { .. })
    ));
    let infinite = encode_f64_values(&[f64::INFINITY, 0.0]);
    assert!(matches!(
        dsp.split_voiceprints_in_two_voices(&infinite, 2),
        Err(TiroDspException::InvalidInput { .. })
    ));
}

#[test]
fn exposes_the_entry_point_through_tiro_dsp() {
    let dsp = TiroDsp::new();
    let values = vec![0.0, 0.0, 1.0, 0.0, 0.0, 1.0];

    let sides = dsp
        .split_voiceprints_in_two_voices(&encode_f64_values(&values), 2)
        .expect("valid matrix");

    assert_eq!(sides, vec![0, 0, 1]);
}
