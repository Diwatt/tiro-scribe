use tiro_dsp::whisper::decoding::token_bitmask::TokenBitmask;

#[test]
fn starts_empty() {
    let bitmask = TokenBitmask::new();

    assert!(!bitmask.is_marked(0));
    assert!(!bitmask.is_marked(51_865));
}

#[test]
fn marks_the_given_token_ids() {
    let bitmask = TokenBitmask::from_token_ids(&[1, 2, 50_258], 51_866);

    assert!(bitmask.is_marked(1));
    assert!(bitmask.is_marked(2));
    assert!(bitmask.is_marked(50_258));
    assert!(!bitmask.is_marked(400));
}

#[test]
fn ignores_ids_outside_the_vocabulary() {
    let bitmask = TokenBitmask::from_token_ids(&[1, 400], 400);

    assert!(bitmask.is_marked(1));
    assert!(!bitmask.is_marked(400));
}
