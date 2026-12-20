use std::sync::Arc;

use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};

use super::band_energy_accumulator::BandEnergyAccumulator;
use super::frame_geometry::FrameGeometry;
use super::frame_window::FrameWindow;

/// High-frequency energy analyzer: eGeMAPS alpha ratio over voiced frames.
pub struct HighFrequencyEnergyAnalyzer<'a> {
    samples: &'a [f64],
    voiced_flags: &'a [u8],
    geometry: FrameGeometry,
    window: FrameWindow,
    spectrum: Vec<Complex<f64>>,
    bin_hz: f64,
    fft: Arc<dyn Fft<f64>>,
}

impl<'a> HighFrequencyEnergyAnalyzer<'a> {
    pub const FFT_SIZE: usize = 512;
    pub const HIGH_BAND_MAX_HZ: f64 = 5000.0;
    pub const HOP_MS: f64 = 10.0;
    pub const LOW_BAND_MAX_HZ: f64 = 1000.0;
    pub const SILENCE_FLOOR_POWER: f64 = 1e-12;
    pub const WINDOW_MS: f64 = 20.0;

    pub fn new(samples: &'a [f64], voiced_flags: &'a [u8], sample_rate_hz: f64) -> Self {
        let geometry = FrameGeometry::from_milliseconds(sample_rate_hz, Self::WINDOW_MS, Self::HOP_MS);
        let window = FrameWindow::hamming(geometry.get_frame_samples());

        Self {
            samples,
            voiced_flags,
            geometry,
            window,
            spectrum: vec![Complex::new(0.0, 0.0); Self::FFT_SIZE],
            bin_hz: sample_rate_hz / Self::FFT_SIZE as f64,
            fft: FftPlanner::<f64>::new().plan_fft_forward(Self::FFT_SIZE),
        }
    }

    pub fn measure(&mut self) -> Option<f64> {
        let nb_frames = self.geometry.get_nb_frames_of(self.samples.len())?;
        let accumulator = self.accumulate_voiced_frames(nb_frames);
        if accumulator.get_nb_voiced_frames() == 0 {
            return None;
        }

        Some(Self::to_alpha_ratio_db(&accumulator))
    }

    fn accumulate_spectrum_energy(&self, accumulator: &mut BandEnergyAccumulator) {
        for bin in 0..=Self::FFT_SIZE / 2 {
            let frequency_hz = bin as f64 * self.bin_hz;
            if frequency_hz > Self::HIGH_BAND_MAX_HZ {
                break;
            }
            let power = self.get_bin_power(bin);
            if frequency_hz < Self::LOW_BAND_MAX_HZ {
                accumulator.add_low_power(power);
            } else {
                accumulator.add_high_power(power);
            }
        }
    }

    fn accumulate_voiced_frames(&mut self, nb_frames: usize) -> BandEnergyAccumulator {
        let mut accumulator = BandEnergyAccumulator::new();
        for frame_index in 0..nb_frames {
            if !self.is_frame_voiced(frame_index) {
                continue;
            }
            self.fill_spectrum(frame_index * self.geometry.get_hop_samples());
            self.accumulate_spectrum_energy(&mut accumulator);
            accumulator.record_frame();
        }

        accumulator
    }

    fn fill_spectrum(&mut self, offset: usize) {
        for value in self.spectrum.iter_mut() {
            *value = Complex::new(0.0, 0.0);
        }
        for index in 0..self.geometry.get_frame_samples() {
            self.spectrum[index].re = self.samples[offset + index] * self.window.get_coefficient_at(index);
        }
        self.fft.process(&mut self.spectrum);
    }

    fn get_bin_power(&self, bin: usize) -> f64 {
        let value = self.spectrum[bin];

        value.re * value.re + value.im * value.im
    }

    fn is_frame_voiced(&self, frame_index: usize) -> bool {
        let voiced_index = frame_index + 1;

        self.voiced_flags.get(voiced_index).copied() == Some(1)
    }

    fn to_alpha_ratio_db(accumulator: &BandEnergyAccumulator) -> f64 {
        10.0 * (accumulator.get_high_power() / accumulator.get_low_power().max(Self::SILENCE_FLOOR_POWER)).log10()
    }
}
