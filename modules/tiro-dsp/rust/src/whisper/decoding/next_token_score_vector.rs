use crate::tiro_dsp_exception::TiroDspException;

/// The model's raw scores for one decode step, read straight from
/// little-endian f32 bytes without decoding or copying the whole vector.
pub struct NextTokenScoreVector<'a> {
    scores_f32_le: &'a [u8],
    nb_tokens: usize,
}

impl<'a> NextTokenScoreVector<'a> {
    pub const BYTES_PER_SCORE: usize = 4;

    pub fn from_little_endian(bytes: &'a [u8], nb_tokens: usize) -> Result<Self, TiroDspException> {
        if nb_tokens == 0 {
            return Err(TiroDspException::InvalidInput {
                detail: "Whisper scores buffer is empty".to_string(),
            });
        }
        if bytes.len() % Self::BYTES_PER_SCORE != 0 {
            return Err(TiroDspException::InvalidInput {
                detail: "Whisper scores must be a little-endian float32 byte buffer".to_string(),
            });
        }
        if bytes.len() / Self::BYTES_PER_SCORE != nb_tokens {
            return Err(TiroDspException::InvalidInput {
                detail: format!(
                    "Whisper scores byte length {} does not match {nb_tokens} tokens",
                    bytes.len()
                ),
            });
        }

        Ok(Self {
            scores_f32_le: bytes,
            nb_tokens,
        })
    }

    pub fn get_nb_tokens(&self) -> usize {
        self.nb_tokens
    }

    pub fn get_score_at(&self, token_id: usize) -> f64 {
        let offset = token_id * Self::BYTES_PER_SCORE;
        let chunk = &self.scores_f32_le[offset..offset + Self::BYTES_PER_SCORE];

        f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]) as f64
    }

    /// The scores of the `first_id..end_id` token range, read four bytes at a
    /// time: no per-token bounds check, one f32 per token.
    pub fn get_scores_of(&self, first_id: usize, end_id: usize) -> impl Iterator<Item = f32> + '_ {
        let bytes_start = first_id * Self::BYTES_PER_SCORE;
        let bytes_end = end_id * Self::BYTES_PER_SCORE;

        self.scores_f32_le[bytes_start..bytes_end]
            .chunks_exact(Self::BYTES_PER_SCORE)
            .map(|chunk| {
                let bytes: [u8; std::mem::size_of::<f32>()] = chunk
                    .try_into()
                    .unwrap_or([0_u8; std::mem::size_of::<f32>()]);

                f32::from_le_bytes(bytes)
            })
    }
}
