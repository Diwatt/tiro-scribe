use crate::tiro_dsp_exception::TiroDspException;

/// Validated audio sample rate in hertz.
pub struct SampleRate {
    hz: f64,
}

impl SampleRate {
    pub fn new(sample_rate_hz: i64) -> Result<Self, TiroDspException> {
        if sample_rate_hz <= 0 {
            return Err(TiroDspException::InvalidInput {
                message: "sampleRateHz must be positive".to_string(),
            });
        }

        Ok(Self {
            hz: sample_rate_hz as f64,
        })
    }

    pub fn get_hz(&self) -> f64 {
        self.hz
    }
}
