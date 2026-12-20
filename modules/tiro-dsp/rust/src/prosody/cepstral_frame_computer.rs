use std::f64::consts::PI;
use std::sync::Arc;

use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};

use super::frame_window::FrameWindow;
use super::theil_sen_trend::TheilSenTrend;

/// Turns one frame into its flattened cepstral spectrum.
pub struct CepstralFrameComputer {
    frame_samples: usize,
    pre_emphasis_coeff: f64,
    window: FrameWindow,
    trend: TheilSenTrend,
    fft: Arc<dyn Fft<f64>>,
    spectrum: Vec<Complex<f64>>,
    log_power: Vec<f64>,
    decibels: Vec<f64>,
}

impl CepstralFrameComputer {
    pub const DECIBEL_FLOOR: f64 = 1e-30;
    pub const FFT_SIZE: usize = 1024;
    pub const NB_BINS: usize = Self::FFT_SIZE / 2 + 1;
    pub const POWER_LOG_FLOOR: f64 = 1e-12;
    pub const PRE_EMPHASIS_HZ: f64 = 50.0;

    pub fn new(sample_rate_hz: f64, frame_samples: usize) -> Self {
        Self {
            frame_samples,
            pre_emphasis_coeff: (-2.0 * PI * Self::PRE_EMPHASIS_HZ / sample_rate_hz).exp(),
            window: FrameWindow::gaussian(frame_samples),
            trend: TheilSenTrend::new(sample_rate_hz, Self::NB_BINS),
            fft: FftPlanner::<f64>::new().plan_fft_forward(Self::FFT_SIZE),
            spectrum: vec![Complex::new(0.0, 0.0); Self::FFT_SIZE],
            log_power: vec![0.0; Self::FFT_SIZE],
            decibels: vec![0.0; Self::NB_BINS],
        }
    }

    pub fn compute_frame(&mut self, samples: &[f64], offset: usize) -> [f64; Self::NB_BINS] {
        self.fill_preemphasized_frame(samples, offset);
        self.fft.process(&mut self.spectrum);
        self.fill_log_power();
        self.mirror_log_power();
        self.inverse_transform();
        self.fill_decibels();
        self.trend.fit(&self.decibels);
        let mut flattened = [0.0; Self::NB_BINS];
        for bin in 0..Self::NB_BINS {
            let difference = (self.decibels[bin] - self.trend.get_trend_at(bin)).max(0.0);
            flattened[bin] = 10.0_f64.powf(difference / 10.0);
        }

        flattened
    }

    fn fill_preemphasized_frame(&mut self, samples: &[f64], offset: usize) {
        for value in self.spectrum.iter_mut() {
            *value = Complex::new(0.0, 0.0);
        }
        for index in 0..self.frame_samples {
            let position = offset + index;
            let current = samples[position];
            let previous = if position > 0 {
                samples[position - 1]
            } else {
                0.0
            };
            let pre_emphasized = current - self.pre_emphasis_coeff * previous;
            self.spectrum[index].re = pre_emphasized * self.window.get_coefficient_at(index);
        }
    }

    fn fill_log_power(&mut self) {
        for bin in 0..Self::NB_BINS {
            let value = self.spectrum[bin];
            let power = value.re * value.re + value.im * value.im;
            self.log_power[bin] = (power + Self::POWER_LOG_FLOOR).ln();
        }
    }

    fn mirror_log_power(&mut self) {
        for bin in 1..Self::NB_BINS - 1 {
            self.log_power[Self::FFT_SIZE - bin] = self.log_power[bin];
        }
        for index in 0..Self::FFT_SIZE {
            self.spectrum[index] = Complex::new(self.log_power[index], 0.0);
        }
    }

    fn inverse_transform(&mut self) {
        for value in self.spectrum.iter_mut() {
            value.im = -value.im;
        }
        self.fft.process(&mut self.spectrum);
        let size = Self::FFT_SIZE as f64;
        for value in self.spectrum.iter_mut() {
            value.re /= size;
            value.im = -value.im / size;
        }
    }

    fn fill_decibels(&mut self) {
        for bin in 0..Self::NB_BINS {
            let value = self.spectrum[bin].re;
            self.decibels[bin] = 10.0 * (value * value + Self::DECIBEL_FLOOR).log10();
        }
    }
}
