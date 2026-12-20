use super::waveform_gain::WaveformGain;
use super::waveform_level::WaveformLevel;

/// The gain policy of the Whisper conditioner: lifts a quiet phrase toward
/// -20 dBFS RMS, never amplifies the noise floor, and caps the lift at +18 dB.
pub struct GainPolicy;

impl GainPolicy {
    pub const MAX_GAIN_DB: f64 = 18.0;
    pub const SILENCE_FLOOR_DBFS: f64 = -50.0;
    pub const TARGET_RMS_DBFS: f64 = -20.0;

    pub fn get_gain_of(level: &WaveformLevel) -> Option<WaveformGain> {
        if level.get_rms() <= 0.0 {
            return None; // digital silence: there is no voice to lift
        }
        let rms_dbfs = level.get_rms_dbfs();
        if rms_dbfs < Self::SILENCE_FLOOR_DBFS {
            return None; // noise floor: amplifying it would only feed the model hiss
        }
        let gain_db = Self::get_gain_db_of(rms_dbfs);
        if gain_db <= 0.0 {
            return None; // already at or above the target: the decoded take wins
        }
        let factor = 10.0_f64.powf(gain_db / 20.0);

        Some(WaveformGain::new(level.get_mean(), factor))
    }

    fn get_gain_db_of(rms_dbfs: f64) -> f64 {
        let candidate_gain_db = Self::TARGET_RMS_DBFS - rms_dbfs;
        if candidate_gain_db.is_nan() || candidate_gain_db < Self::MAX_GAIN_DB {
            candidate_gain_db
        } else {
            Self::MAX_GAIN_DB
        }
    }
}
