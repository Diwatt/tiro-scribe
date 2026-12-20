/// Running low-band, high-band power and voiced-frame accumulators.
pub struct BandEnergyAccumulator {
    low_power: f64,
    high_power: f64,
    nb_voiced_frames: usize,
}

impl BandEnergyAccumulator {
    pub fn new() -> Self {
        Self {
            low_power: 0.0,
            high_power: 0.0,
            nb_voiced_frames: 0,
        }
    }

    pub fn add_high_power(&mut self, power: f64) {
        self.high_power += power;
    }

    pub fn add_low_power(&mut self, power: f64) {
        self.low_power += power;
    }

    pub fn get_high_power(&self) -> f64 {
        self.high_power
    }

    pub fn get_low_power(&self) -> f64 {
        self.low_power
    }

    pub fn get_nb_voiced_frames(&self) -> usize {
        self.nb_voiced_frames
    }

    pub fn record_frame(&mut self) {
        self.nb_voiced_frames += 1;
    }
}
