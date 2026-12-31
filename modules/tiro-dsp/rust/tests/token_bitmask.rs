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

#[cfg(kani)]
mod kani_proofs {
    use tiro_dsp::whisper::decoding::token_bitmask::TokenBitmask;

    /// Callers validate the vocabulary size (`SuppressedTokenLookup::validate_nb_tokens`)
    /// before they build a bitmask: up to that contract, no token id can panic.
    #[kani::proof]
    #[kani::unwind(6)]
    fn from_token_ids_never_panics_for_a_validated_vocabulary() {
        let nb_tokens: usize = kani::any();
        kani::assume(nb_tokens <= TokenBitmask::MAX_VOCABULARY_SIZE);
        let token_ids: Vec<usize> = kani::vec::any_vec::<usize, 4>();

        let _ = TokenBitmask::from_token_ids(&token_ids, nb_tokens);
    }

    #[kani::proof]
    fn is_marked_never_panics_inside_the_vocabulary() {
        let token_id: usize = kani::any();
        kani::assume(token_id < TokenBitmask::MAX_VOCABULARY_SIZE);

        assert!(!TokenBitmask::new().is_marked(token_id));
    }

    #[kani::proof]
    #[kani::unwind(4)]
    fn from_token_ids_marks_exactly_the_ids_below_nb_tokens() {
        let nb_tokens: usize = kani::any();
        kani::assume(nb_tokens <= TokenBitmask::MAX_VOCABULARY_SIZE);
        let token_id: usize = kani::any();
        kani::assume(token_id < TokenBitmask::MAX_VOCABULARY_SIZE);

        let bitmask = TokenBitmask::from_token_ids(&[token_id], nb_tokens);

        assert_eq!(bitmask.is_marked(token_id), token_id < nb_tokens);
    }
}
