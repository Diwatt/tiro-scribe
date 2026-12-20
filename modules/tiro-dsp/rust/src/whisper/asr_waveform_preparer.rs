use crate::tiro_dsp_exception::TiroDspException;

use super::gain_policy::GainPolicy;
use super::soft_knee::SoftKnee;
use super::waveform_gain::WaveformGain;
use super::waveform_level::WaveformLevel;
use super::waveform_take::WaveformTake;

/// Conditions the samples handed to Whisper: lifts a quiet phrase toward the
/// level the model expects, soft-limits the peaks, pads (or truncates) to the
/// frozen segment and validates the range. Mirrors the TypeScript
/// AsrInputNormalizer plus FixedLengthBuffer.fit and the engine range check.
pub struct AsrWaveformPreparer {
    target_sample_count: usize,
}

impl AsrWaveformPreparer {
    pub fn new(target_sample_count: i64) -> Result<Self, TiroDspException> {
        let count = usize::try_from(target_sample_count).map_err(|_| TiroDspException::InvalidInput {
            detail: "targetSampleCount must be positive".to_string(),
        })?;
        if count == 0 {
            return Err(TiroDspException::InvalidInput {
                detail: "targetSampleCount must be positive".to_string(),
            });
        }

        Ok(Self {
            target_sample_count: count,
        })
    }

    pub fn prepare(&self, samples_f32_le: &[u8]) -> Result<Vec<u8>, TiroDspException> {
        let take = WaveformTake::from_little_endian(samples_f32_le)?;
        let gain = GainPolicy::get_gain_of(&WaveformLevel::measure(&take));
        let mut output = vec![0_u8; self.target_sample_count * WaveformTake::BYTES_PER_SAMPLE];
        let nb_conditioned = take.get_nb_samples().min(self.target_sample_count);
        for index in 0..nb_conditioned {
            let conditioned = Self::condition_sample(take.get_sample_at(index), gain.as_ref())?;
            Self::write_sample(&mut output, index, conditioned);
        }

        Ok(output)
    }

    fn condition_sample(sample: f32, gain: Option<&WaveformGain>) -> Result<f32, TiroDspException> {
        Self::validate_sample(sample)?;
        let conditioned = match gain {
            Some(gain) => SoftKnee::apply(gain.apply_to(sample)) as f32,
            None => sample,
        };
        Self::validate_sample(conditioned)?;

        Ok(conditioned)
    }

    fn validate_sample(sample: f32) -> Result<(), TiroDspException> {
        if !sample.is_finite() || sample < -1.0 || sample > 1.0 {
            return Err(TiroDspException::InvalidInput {
                detail: "Whisper expects float samples within [-1, 1]".to_string(),
            });
        }

        Ok(())
    }

    fn write_sample(output: &mut [u8], index: usize, sample: f32) {
        let offset = index * WaveformTake::BYTES_PER_SAMPLE;
        output[offset..offset + WaveformTake::BYTES_PER_SAMPLE].copy_from_slice(&sample.to_le_bytes());
    }
}
