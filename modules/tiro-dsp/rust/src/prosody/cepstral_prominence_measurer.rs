use super::cepstral_frame_history::CepstralFrameHistory;

/// Finds the smoothed cepstral peak in the pitch quefrency band and returns
/// its parabolically interpolated prominence in decibels.
pub struct CepstralProminenceMeasurer {
    bin_low: i32,
    bin_high: i32,
}

impl CepstralProminenceMeasurer {
    pub const PEAK_TIE_TOLERANCE: f64 = 1e-12;
    pub const PITCH_CEILING_HZ: f64 = 330.0;
    pub const PITCH_FLOOR_HZ: f64 = 60.0;
    pub const PROMINENCE_FLOOR: f64 = 1e-30;

    pub fn new(sample_rate_hz: f64) -> Self {
        let quefrency_step_s = 1.0 / sample_rate_hz;
        let bin_low = (1.0 / Self::PITCH_CEILING_HZ / quefrency_step_s).ceil() as i32;
        let bin_high = (1.0 / Self::PITCH_FLOOR_HZ / quefrency_step_s).floor() as i32;

        Self { bin_low, bin_high }
    }

    pub fn measure_frame_at(&self, history: &CepstralFrameHistory, nb_frames: usize, frame_index: usize) -> f64 {
        let mut best_bin = self.bin_low;
        let mut best_value = f64::NEG_INFINITY;
        for bin in self.bin_low..=self.bin_high {
            let value = history.get_smoothed_at(bin, frame_index, nb_frames);
            if value > best_value + Self::PEAK_TIE_TOLERANCE * best_value.max(1.0) {
                best_value = value;
                best_bin = bin;
            }
        }
        let peak_db = Self::to_db(best_value);
        if best_bin <= self.bin_low || best_bin >= self.bin_high {
            return peak_db;
        }
        let left_db = Self::to_db(history.get_smoothed_at(best_bin - 1, frame_index, nb_frames));
        let right_db = Self::to_db(history.get_smoothed_at(best_bin + 1, frame_index, nb_frames));
        let denominator = left_db - 2.0 * peak_db + right_db;
        let delta = if denominator != 0.0 {
            (0.5 * (left_db - right_db)) / denominator
        } else {
            0.0
        };

        peak_db - 0.25 * (left_db - right_db) * delta
    }

    fn to_db(value: f64) -> f64 {
        10.0 * value.max(Self::PROMINENCE_FLOOR).log10()
    }
}
