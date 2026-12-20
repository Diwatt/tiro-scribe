use crate::tiro_dsp_exception::TiroDspException;

/// One take of samples read straight from little-endian f32 bytes: the
/// zero-copy input of the conditioning chain.
pub struct WaveformTake<'a> {
    samples_f32_le: &'a [u8],
    nb_samples: usize,
}

impl<'a> WaveformTake<'a> {
    pub const BYTES_PER_SAMPLE: usize = 4;

    pub fn from_little_endian(samples_f32_le: &'a [u8]) -> Result<Self, TiroDspException> {
        if samples_f32_le.len() % Self::BYTES_PER_SAMPLE != 0 {
            return Err(TiroDspException::InvalidInput {
                detail: "samples must be a little-endian float32 byte buffer".to_string(),
            });
        }

        Ok(Self {
            samples_f32_le,
            nb_samples: samples_f32_le.len() / Self::BYTES_PER_SAMPLE,
        })
    }

    pub fn get_nb_samples(&self) -> usize {
        self.nb_samples
    }

    pub fn get_sample_at(&self, index: usize) -> f32 {
        let offset = index * Self::BYTES_PER_SAMPLE;
        let chunk = &self.samples_f32_le[offset..offset + Self::BYTES_PER_SAMPLE];

        f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]])
    }
}
