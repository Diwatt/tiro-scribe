/// One bit per token id of a vocabulary, held on the stack: no heap
/// allocation, one word per 64 tokens.
pub struct TokenBitmask {
    words: [u64; Self::NB_WORDS],
}

impl TokenBitmask {
    pub const MAX_VOCABULARY_SIZE: usize = 65_536;
    pub const NB_WORDS: usize = Self::MAX_VOCABULARY_SIZE / 64;
    pub const WORD_BITS: usize = 64;

    pub fn new() -> Self {
        Self {
            words: [0_u64; Self::NB_WORDS],
        }
    }

    pub fn from_token_ids(token_ids: &[usize], nb_tokens: usize) -> Self {
        let mut bitmask = Self::new();
        for token_id in token_ids {
            if *token_id < nb_tokens {
                bitmask.mark(*token_id);
            }
        }

        bitmask
    }

    pub fn is_marked(&self, token_id: usize) -> bool {
        let word = token_id / Self::WORD_BITS;
        let mask = 1_u64 << (token_id % Self::WORD_BITS);

        self.words[word] & mask != 0
    }

    fn mark(&mut self, token_id: usize) {
        let word = token_id / Self::WORD_BITS;
        let mask = 1_u64 << (token_id % Self::WORD_BITS);
        self.words[word] |= mask;
    }
}
