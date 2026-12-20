use std::f64::consts::PI;

/// Window coefficients applied to one frame before the FFT.
pub struct FrameWindow {
    coefficients: Vec<f64>,
}

impl FrameWindow {
    pub const GAUSSIAN_SIGMA_DIVISOR: f64 = 4.0;
    pub const HAMMING_ALPHA: f64 = 0.54;
    pub const HAMMING_BETA: f64 = 0.46;

    pub fn gaussian(size: usize) -> Self {
        let sigma = size as f64 / Self::GAUSSIAN_SIGMA_DIVISOR;
        let centre = (size as f64 - 1.0) / 2.0;
        let coefficients = (0..size)
            .map(|index| {
                let distance = (index as f64 - centre) / sigma;
                (-0.5 * distance * distance).exp()
            })
            .collect();

        Self { coefficients }
    }

    pub fn hamming(size: usize) -> Self {
        if size <= 1 {
            return Self {
                coefficients: vec![1.0; size],
            };
        }
        let denominator = (size - 1) as f64;
        let coefficients = (0..size)
            .map(|index| {
                let angle = (2.0 * PI * index as f64) / denominator;
                Self::HAMMING_ALPHA - Self::HAMMING_BETA * angle.cos()
            })
            .collect();

        Self { coefficients }
    }

    pub fn get_coefficient_at(&self, index: usize) -> f64 {
        self.coefficients[index]
    }
}
