/// Theil-Sen robust linear trend fitted over the cepstral bins.
pub struct TheilSenTrend {
    quefrency_step_s: f64,
    fit_start_bin: usize,
    points_x: Vec<f64>,
    points_y: Vec<f64>,
    slope_candidates: Vec<f64>,
    residuals: Vec<f64>,
    trend_slope: f64,
    trend_intercept: f64,
}

impl TheilSenTrend {
    pub const FIT_FROM_MS: f64 = 1.0;
    pub const PAIR_GAPS: [usize; 2] = [8, 16];
    pub const SAMPLE_STEP_BINS: usize = 8;

    pub fn new(sample_rate_hz: f64, nb_bins: usize) -> Self {
        let quefrency_step_s = 1.0 / sample_rate_hz;
        let fit_start_bin = ((Self::FIT_FROM_MS / 1000.0) * sample_rate_hz).ceil() as usize;
        let nb_trend_points = if fit_start_bin < nb_bins {
            (nb_bins - 1 - fit_start_bin) / Self::SAMPLE_STEP_BINS + 1
        } else {
            0
        };
        let nb_slope_candidates: usize = Self::PAIR_GAPS
            .iter()
            .map(|gap| nb_trend_points.saturating_sub(*gap))
            .sum();

        Self {
            quefrency_step_s,
            fit_start_bin,
            points_x: vec![0.0; nb_trend_points],
            points_y: vec![0.0; nb_trend_points],
            slope_candidates: vec![0.0; nb_slope_candidates],
            residuals: vec![0.0; nb_trend_points],
            trend_slope: 0.0,
            trend_intercept: 0.0,
        }
    }

    pub fn fit(&mut self, decibels: &[f64]) {
        self.fill_points(decibels);
        let nb_candidates = self.collect_slope_candidates();
        self.trend_slope = Self::get_median_of(&mut self.slope_candidates[..nb_candidates]);
        self.compute_residuals();
        self.trend_intercept = Self::get_median_of(&mut self.residuals);
    }

    pub fn get_trend_at(&self, bin: usize) -> f64 {
        self.trend_intercept + self.trend_slope * bin as f64 * self.quefrency_step_s
    }

    fn append_slope_candidates_for_gap(&mut self, gap: usize, first_candidate_index: usize) -> usize {
        let mut nb_candidates = first_candidate_index;
        let nb_points = self.points_x.len();
        for index in 0..nb_points.saturating_sub(gap) {
            let from_x = self.points_x[index];
            let to_x = self.points_x[index + gap];
            if to_x != from_x {
                let from_y = self.points_y[index];
                let to_y = self.points_y[index + gap];
                self.slope_candidates[nb_candidates] = (to_y - from_y) / (to_x - from_x);
                nb_candidates += 1;
            }
        }

        nb_candidates
    }

    fn collect_slope_candidates(&mut self) -> usize {
        let mut nb_candidates = 0usize;
        for gap in Self::PAIR_GAPS {
            nb_candidates = self.append_slope_candidates_for_gap(gap, nb_candidates);
        }

        nb_candidates
    }

    fn compute_residuals(&mut self) {
        for index in 0..self.points_x.len() {
            self.residuals[index] = self.points_y[index] - self.trend_slope * self.points_x[index];
        }
    }

    fn fill_points(&mut self, decibels: &[f64]) {
        for index in 0..self.points_x.len() {
            let bin = self.fit_start_bin + index * Self::SAMPLE_STEP_BINS;
            self.points_x[index] = bin as f64 * self.quefrency_step_s;
            self.points_y[index] = decibels[bin];
        }
    }

    fn get_median_of(values: &mut [f64]) -> f64 {
        if values.is_empty() {
            return 0.0;
        }
        values.sort_by(|left, right| left.partial_cmp(right).unwrap_or(std::cmp::Ordering::Equal));
        let middle = values.len() / 2;
        if values.len() % 2 == 1 {
            return values[middle];
        }

        (values[middle - 1] + values[middle]) / 2.0
    }
}
