use crate::tiro_dsp_exception::TiroDspException;

/// Validated preemphasis coefficient in [0, 1].
pub struct Preemphasis {
    coeff: f32,
}

impl Preemphasis {
    pub fn new(preemph_coeff: f64) -> Result<Self, TiroDspException> {
        if !(0.0..=1.0).contains(&preemph_coeff) {
            return Err(TiroDspException::InvalidInput {
                message: "preemphCoeff must be in [0, 1]".to_string(),
            });
        }

        Ok(Self {
            coeff: preemph_coeff as f32,
        })
    }

    pub fn get_coeff(&self) -> f32 {
        self.coeff
    }
}
