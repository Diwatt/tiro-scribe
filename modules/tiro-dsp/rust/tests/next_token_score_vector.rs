use tiro_dsp::whisper::decoding::next_token_score_vector::NextTokenScoreVector;
use tiro_dsp::TiroDspException;

#[test]
fn reads_little_endian_scores_as_f64() {
    let mut bytes = Vec::new();
    bytes.extend_from_slice(&1.5_f32.to_le_bytes());
    bytes.extend_from_slice(&(-2.25_f32).to_le_bytes());
    let scores = NextTokenScoreVector::from_little_endian(&bytes, 2).expect("valid scores");

    assert_eq!(scores.get_nb_tokens(), 2);
    assert_eq!(scores.get_score_at(0), 1.5_f64);
    assert_eq!(scores.get_score_at(1), -2.25_f64);
}

#[test]
fn rejects_an_empty_score_vector() {
    let error = NextTokenScoreVector::from_little_endian(&[], 0).err().expect("empty rejected");

    assert!(matches!(error, TiroDspException::InvalidInput { .. }));
    assert_eq!(error.to_string(), "Whisper scores buffer is empty");
}

#[test]
fn rejects_a_malformed_byte_length() {
    let error = NextTokenScoreVector::from_little_endian(&[0, 0, 0], 1).err().expect("malformed rejected");

    assert_eq!(error.to_string(), "Whisper scores must be a little-endian float32 byte buffer");
}

#[test]
fn rejects_a_byte_length_that_does_not_match_the_token_count() {
    let bytes = vec![0_u8; 8];

    let error = NextTokenScoreVector::from_little_endian(&bytes, 3).err().expect("mismatch rejected");

    assert_eq!(error.to_string(), "Whisper scores byte length 8 does not match 3 tokens");
}

#[test]
fn iterates_the_scores_of_a_token_range_as_f32() {
    let mut bytes = Vec::new();
    for score in [1.5_f32, -2.25, 0.0, 7.125] {
        bytes.extend_from_slice(&score.to_le_bytes());
    }
    let scores = NextTokenScoreVector::from_little_endian(&bytes, 4).expect("valid scores");

    let read: Vec<f32> = scores.get_scores_of(1, 4).collect();

    assert_eq!(read, vec![-2.25_f32, 0.0, 7.125]);
}

#[test]
fn iterates_an_empty_score_range_without_yielding() {
    let bytes = vec![0_u8; 4];
    let scores = NextTokenScoreVector::from_little_endian(&bytes, 1).expect("valid scores");

    assert_eq!(scores.get_scores_of(1, 1).count(), 0);
}
