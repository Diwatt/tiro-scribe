/// Soft-knee saturation of the conditioned Whisper samples: identity below the
/// knee, a tanh shoulder up to the ceiling, so an amplified peak stays inside
/// (-1, 1) without a hard clip.
pub struct SoftKnee;

impl SoftKnee {
    pub const CEILING: f64 = 0.995;
    pub const KNEE: f64 = 0.8;

    pub fn apply(value: f64) -> f64 {
        let magnitude = value.abs();
        if magnitude <= Self::KNEE {
            return value;
        }
        let span = Self::CEILING - Self::KNEE;
        let shoulder = (magnitude - Self::KNEE) / span;
        let compressed = Self::KNEE + span * shoulder.tanh();

        value.signum() * compressed
    }
}
