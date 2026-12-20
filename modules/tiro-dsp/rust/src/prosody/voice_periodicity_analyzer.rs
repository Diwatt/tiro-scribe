use super::cepstral_frame_computer::CepstralFrameComputer;
use super::cepstral_frame_history::CepstralFrameHistory;
use super::cepstral_prominence_measurer::CepstralProminenceMeasurer;
use super::frame_geometry::FrameGeometry;

/// Voice periodicity analyzer: smoothed cepstral peak prominence over all frames.
pub struct VoicePeriodicityAnalyzer<'a> {
    samples: &'a [f64],
    geometry: FrameGeometry,
    has_voiced_frame: bool,
    frame_computer: CepstralFrameComputer,
    frame_history: CepstralFrameHistory,
    prominence: CepstralProminenceMeasurer,
}

impl<'a> VoicePeriodicityAnalyzer<'a> {
    pub const HOP_MS: f64 = 5.0;
    pub const WINDOW_MS: f64 = 50.0;

    pub fn new(samples: &'a [f64], sample_rate_hz: f64, has_voiced_frame: bool) -> Self {
        let geometry = FrameGeometry::from_milliseconds(sample_rate_hz, Self::WINDOW_MS, Self::HOP_MS);
        let frame_samples = geometry.get_frame_samples();

        Self {
            samples,
            geometry,
            has_voiced_frame,
            frame_computer: CepstralFrameComputer::new(sample_rate_hz, frame_samples),
            frame_history: CepstralFrameHistory::new(),
            prominence: CepstralProminenceMeasurer::new(sample_rate_hz),
        }
    }

    pub fn measure(&mut self) -> Option<f64> {
        if !self.has_voiced_frame {
            return None;
        }
        let nb_frames = self.geometry.get_nb_frames_of(self.samples.len())?;
        let total_prominence = self.accumulate_prominence(nb_frames);

        Some(total_prominence / nb_frames as f64)
    }

    fn accumulate_prominence(&mut self, nb_frames: usize) -> f64 {
        let mut total_prominence = 0.0;
        self.accumulate_ready_prominence(nb_frames, &mut total_prominence);
        self.accumulate_trailing_prominence(nb_frames, &mut total_prominence);

        total_prominence
    }

    fn accumulate_ready_prominence(&mut self, nb_frames: usize, total_prominence: &mut f64) {
        let flush_delay = CepstralFrameHistory::TIME_SMOOTHING_HALF_WIDTH_FRAMES;
        for frame_index in 0..nb_frames {
            self.push_frame(frame_index);
            if let Some(ready_index) = frame_index.checked_sub(flush_delay) {
                *total_prominence += self.measure_prominence_at(nb_frames, ready_index);
            }
        }
    }

    fn accumulate_trailing_prominence(&self, nb_frames: usize, total_prominence: &mut f64) {
        let flush_delay = CepstralFrameHistory::TIME_SMOOTHING_HALF_WIDTH_FRAMES;
        let first_trailing_frame = nb_frames.saturating_sub(flush_delay);
        for frame_index in first_trailing_frame..nb_frames {
            *total_prominence += self.measure_prominence_at(nb_frames, frame_index);
        }
    }

    fn measure_prominence_at(&self, nb_frames: usize, frame_index: usize) -> f64 {
        self.prominence.measure_frame_at(&self.frame_history, nb_frames, frame_index)
    }

    fn push_frame(&mut self, frame_index: usize) {
        let offset = frame_index * self.geometry.get_hop_samples();
        let flattened = self.frame_computer.compute_frame(self.samples, offset);
        self.frame_history.push(frame_index, flattened);
    }
}
