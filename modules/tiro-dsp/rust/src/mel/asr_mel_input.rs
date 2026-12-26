use crate::tiro_dsp_exception::TiroDspException;

/// Parakeet encoder input: per-band normalized NeMo log-mel frames,
/// zero-padded to the frozen frame count.
pub struct AsrMelInput {
    values: Vec<f32>,
    real_frames: usize,
}

impl AsrMelInput {
    pub const NUM_FRAMES: usize = 2800;
    pub const NUM_MEL_BINS: usize = 128;

    pub fn new(values: Vec<f32>, real_frames: usize) -> Result<Self, TiroDspException> {
        let expected_nb_values = Self::NUM_FRAMES * Self::NUM_MEL_BINS;
        if values.len() != expected_nb_values {
            return Err(TiroDspException::InvalidInput {
                detail: format!("mel input must hold {expected_nb_values} values"),
            });
        }
        if real_frames > Self::NUM_FRAMES {
            return Err(TiroDspException::InvalidInput {
                detail: format!("realFrames must not exceed {}", Self::NUM_FRAMES),
            });
        }

        Ok(Self { values, real_frames })
    }

    pub fn get_num_frames(&self) -> usize {
        Self::NUM_FRAMES
    }

    pub fn get_num_mel_bins(&self) -> usize {
        Self::NUM_MEL_BINS
    }

    pub fn get_real_frames(&self) -> usize {
        self.real_frames
    }

    pub fn get_values(&self) -> &[f32] {
        &self.values
    }
}
