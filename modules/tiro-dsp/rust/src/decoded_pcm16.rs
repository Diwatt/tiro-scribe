use crate::tiro_dsp_exception::TiroDspException;

/// Mono signal decoded from a little-endian 16-bit PCM byte payload.
pub struct DecodedPcm16 {
    samples: Vec<f32>,
}

impl DecodedPcm16 {
    pub fn from_little_endian(bytes: &[u8]) -> Result<Self, TiroDspException> {
        if bytes.is_empty() {
            return Err(TiroDspException::InvalidInput {
                message: "PCM input is empty".to_string(),
            });
        }
        if bytes.len() % 2 != 0 {
            return Err(TiroDspException::InvalidInput {
                message: "PCM input must be a 16-bit little-endian byte buffer".to_string(),
            });
        }
        let mut samples = Vec::with_capacity(bytes.len() / 2);
        for chunk in bytes.chunks_exact(2) {
            let value = i16::from_le_bytes([chunk[0], chunk[1]]);
            samples.push((value as f64 * (1.0 / 32768.0)) as f32);
        }

        Ok(Self { samples })
    }

    pub fn get_samples(&self) -> &[f32] {
        &self.samples
    }
}
