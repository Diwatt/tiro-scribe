/// Row-major float32 little-endian spectrogram returned across the UniFFI boundary.
#[derive(Debug, uniffi::Record)]
pub struct MelSpectrogramResult {
    pub data_f32_le: Vec<u8>,
    pub num_frames: u32,
    pub num_mel_bins: u32,
}

impl MelSpectrogramResult {
    pub fn from_values(values: &[f32], num_frames: usize, num_mel_bins: usize) -> Self {
        let mut data_f32_le = Vec::with_capacity(values.len() * 4);
        for value in values {
            data_f32_le.extend_from_slice(&value.to_le_bytes());
        }

        Self {
            data_f32_le,
            num_frames: num_frames as u32,
            num_mel_bins: num_mel_bins as u32,
        }
    }
}
