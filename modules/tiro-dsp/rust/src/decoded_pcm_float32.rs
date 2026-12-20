use crate::tiro_dsp_exception::TiroDspException;

/// Mono signal decoded from a little-endian 32-bit float byte payload.
pub struct DecodedPcmFloat32 {
    samples: Vec<f64>,
}

impl DecodedPcmFloat32 {
    pub fn from_little_endian(bytes: &[u8]) -> Result<Self, TiroDspException> {
        if bytes.len() % 4 != 0 {
            return Err(TiroDspException::InvalidInput {
                message: "samples must be a little-endian float32 byte buffer".to_string(),
            });
        }
        let mut samples = Vec::with_capacity(bytes.len() / 4);
        for chunk in bytes.chunks_exact(4) {
            let value = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
            samples.push(value as f64);
        }

        Ok(Self { samples })
    }

    pub fn get_samples(&self) -> &[f64] {
        &self.samples
    }
}
