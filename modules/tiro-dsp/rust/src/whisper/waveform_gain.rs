/// The gain a take needs: the DC mean to remove and the linear factor to apply
/// to the centered samples.
pub struct WaveformGain {
    mean: f64,
    factor: f64,
}

impl WaveformGain {
    pub fn new(mean: f64, factor: f64) -> Self {
        Self { mean, factor }
    }

    pub fn apply_to(&self, sample: f32) -> f64 {
        (f64::from(sample) - self.mean) * self.factor
    }

    pub fn get_factor(&self) -> f64 {
        self.factor
    }

    pub fn get_mean(&self) -> f64 {
        self.mean
    }
}
