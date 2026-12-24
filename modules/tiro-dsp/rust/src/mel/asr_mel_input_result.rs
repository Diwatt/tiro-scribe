use super::asr_mel_input::AsrMelInput;

/// Fixed ASR mel input returned across the UniFFI boundary: row-major f32
/// little-endian values, the frozen counts and the real frames before padding.
#[derive(Debug, uniffi::Record)]
pub struct AsrMelInputResult {
    pub data_f32_le: Vec<u8>,
    pub num_frames: u32,
    pub num_mel_bins: u32,
    pub real_frames: u32,
}

impl AsrMelInputResult {
    pub fn from_input(mel_input: &AsrMelInput) -> Self {
        let values = mel_input.get_values();
        let mut data_f32_le = Vec::with_capacity(values.len() * 4);
        for value in values {
            data_f32_le.extend_from_slice(&value.to_le_bytes());
        }

        Self {
            data_f32_le,
            num_frames: mel_input.get_num_frames() as u32,
            num_mel_bins: mel_input.get_num_mel_bins() as u32,
            real_frames: mel_input.get_real_frames() as u32,
        }
    }
}
