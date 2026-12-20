use crate::sample_rate::SampleRate;
use crate::tiro_dsp_exception::TiroDspException;

/// Validated mel frame geometry.
pub struct MelGeometry {
    sample_rate_hz: f32,
    num_mel_bins: usize,
    frame_shift_ms: f32,
    frame_length_ms: f32,
}

impl MelGeometry {
    pub fn new(
        sample_rate_hz: i64,
        num_mel_bins: i64,
        frame_shift_ms: f64,
        frame_length_ms: f64,
    ) -> Result<Self, TiroDspException> {
        let sample_rate = SampleRate::new(sample_rate_hz)?;
        if num_mel_bins < 3 {
            return Err(TiroDspException::InvalidInput {
                message: "numMelBins must be at least 3".to_string(),
            });
        }
        if !(frame_shift_ms > 0.0 && frame_length_ms > 0.0) {
            return Err(TiroDspException::InvalidInput {
                message: "frameShiftMs and frameLengthMs must be positive".to_string(),
            });
        }

        Ok(Self {
            sample_rate_hz: sample_rate.get_hz() as f32,
            num_mel_bins: num_mel_bins as usize,
            frame_shift_ms: frame_shift_ms as f32,
            frame_length_ms: frame_length_ms as f32,
        })
    }

    pub fn get_frame_length_ms(&self) -> f32 {
        self.frame_length_ms
    }

    pub fn get_frame_shift_ms(&self) -> f32 {
        self.frame_shift_ms
    }

    pub fn get_num_mel_bins(&self) -> usize {
        self.num_mel_bins
    }

    pub fn get_sample_rate_hz(&self) -> f32 {
        self.sample_rate_hz
    }
}
