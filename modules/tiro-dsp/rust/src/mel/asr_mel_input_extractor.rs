use crate::tiro_dsp_exception::TiroDspException;

use super::asr_mel_input::AsrMelInput;
use super::nemo_log_mel_spectrogram::NemoLogMelSpectrogram;

/// Builds the Parakeet encoder mel input (variant A): NeMo log-mel
/// normalized per band on the real frames, then zero-padded to 2800 frames.
pub struct AsrMelInputExtractor {
    log_mel: NemoLogMelSpectrogram,
}

impl AsrMelInputExtractor {
    pub const SAMPLE_RATE_HZ: f32 = 16_000.0;
    pub const FRAME_SHIFT_MS: f32 = 10.0;
    pub const FRAME_LENGTH_MS: f32 = 25.0;
    pub const PREEMPH_COEFF: f32 = 0.97;

    pub fn new() -> Result<Self, TiroDspException> {
        let log_mel = NemoLogMelSpectrogram::new(
            Self::SAMPLE_RATE_HZ,
            AsrMelInput::NUM_MEL_BINS,
            Self::FRAME_SHIFT_MS,
            Self::FRAME_LENGTH_MS,
            Self::PREEMPH_COEFF,
        )
        .map_err(|detail| TiroDspException::InvalidInput { detail })?;

        Ok(Self { log_mel })
    }

    pub fn extract(&mut self, samples: &[f32]) -> Result<AsrMelInput, TiroDspException> {
        let normalized = self.log_mel.extract(samples);
        let nb_real_frames = (normalized.len() / AsrMelInput::NUM_MEL_BINS).min(AsrMelInput::NUM_FRAMES);
        let mut values = vec![0.0_f32; AsrMelInput::NUM_FRAMES * AsrMelInput::NUM_MEL_BINS];
        let nb_values = nb_real_frames * AsrMelInput::NUM_MEL_BINS;
        values[..nb_values].copy_from_slice(&normalized[..nb_values]);

        AsrMelInput::new(values, nb_real_frames)
    }
}
