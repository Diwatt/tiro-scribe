/// Streaming log-sum-exp of a set of scores: one pass, no stored copy, exact
/// in f64 through compensated (Neumaier) summation. -infinity adds no mass,
/// NaN poisons the result. Terms more than 60 below the maximum are skipped:
/// each contributes under e^-60, far below the f64 resolution of the sum.
pub struct ScoreMassAccumulator {
    max_score: f64,
    scaled_sum: f64,
    compensation: f64,
    has_value: bool,
    is_poisoned: bool,
}

impl ScoreMassAccumulator {
    pub const NEGLIGIBLE_MARGIN: f64 = 60.0;

    pub fn new() -> Self {
        Self {
            max_score: f64::NEG_INFINITY,
            scaled_sum: 0.0,
            compensation: 0.0,
            has_value: false,
            is_poisoned: false,
        }
    }

    pub fn add(&mut self, score: f64) {
        if score.is_nan() {
            self.is_poisoned = true;
            return;
        }
        if score == f64::NEG_INFINITY {
            return;
        }
        if !self.has_value || score > self.max_score {
            if self.has_value {
                let scale = (self.max_score - score).exp();
                self.scaled_sum = (self.scaled_sum + self.compensation) * scale;
                self.compensation = 0.0;
            }
            self.max_score = score;
            self.add_term(1.0);
            self.has_value = true;
            return;
        }
        if score < self.max_score - Self::NEGLIGIBLE_MARGIN {
            return;
        }
        self.add_term((score - self.max_score).exp());
    }

    pub fn get_log_sum_exp(&self) -> f64 {
        if self.is_poisoned {
            return f64::NAN;
        }
        if !self.has_value {
            return f64::NEG_INFINITY;
        }

        self.max_score + (self.scaled_sum + self.compensation).ln()
    }

    fn add_term(&mut self, term: f64) {
        let sum = self.scaled_sum + term;
        if self.scaled_sum.abs() >= term.abs() {
            self.compensation += (self.scaled_sum - sum) + term;
        } else {
            self.compensation += (term - sum) + self.scaled_sum;
        }
        self.scaled_sum = sum;
    }
}

impl Default for ScoreMassAccumulator {
    fn default() -> Self {
        Self::new()
    }
}
