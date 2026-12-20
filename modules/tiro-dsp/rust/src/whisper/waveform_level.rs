use super::waveform_take::WaveformTake;

/// The level of one take: its DC mean and its centered RMS, measured over the
/// raw samples before any conditioning.
pub struct WaveformLevel {
    mean: f64,
    rms: f64,
}

impl WaveformLevel {
    pub fn measure(take: &WaveformTake) -> Self {
        let nb_samples = take.get_nb_samples();
        if nb_samples == 0 {
            return Self { mean: 0.0, rms: 0.0 };
        }
        let mean = Self::measure_mean(take, nb_samples);
        let rms = Self::measure_rms(take, nb_samples, mean);

        Self { mean, rms }
    }

    pub fn get_mean(&self) -> f64 {
        self.mean
    }

    pub fn get_rms(&self) -> f64 {
        self.rms
    }

    pub fn get_rms_dbfs(&self) -> f64 {
        20.0 * self.rms.log10()
    }

    fn measure_mean(take: &WaveformTake, nb_samples: usize) -> f64 {
        let mut sum = 0.0_f64;
        for index in 0..nb_samples {
            sum += f64::from(take.get_sample_at(index));
        }

        sum / nb_samples as f64
    }

    fn measure_rms(take: &WaveformTake, nb_samples: usize, mean: f64) -> f64 {
        let mut sum_of_squares = 0.0_f64;
        for index in 0..nb_samples {
            let sample = f64::from(take.get_sample_at(index));
            sum_of_squares += sample * sample;
        }
        let variance = sum_of_squares / nb_samples as f64 - mean * mean;
        let clamped_variance = if variance < 0.0 { 0.0 } else { variance };

        clamped_variance.sqrt()
    }
}
