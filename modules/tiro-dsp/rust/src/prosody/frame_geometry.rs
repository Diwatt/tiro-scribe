/// Frame length and hop in samples, and how many whole frames a signal yields.
pub struct FrameGeometry {
    frame_samples: usize,
    hop_samples: usize,
}

impl FrameGeometry {
    pub fn from_milliseconds(sample_rate_hz: f64, window_ms: f64, hop_ms: f64) -> Self {
        let frame_samples = (window_ms * sample_rate_hz / 1000.0).round() as usize;
        let hop_samples = (hop_ms * sample_rate_hz / 1000.0).round() as usize;

        Self {
            frame_samples,
            hop_samples,
        }
    }

    pub fn get_frame_samples(&self) -> usize {
        self.frame_samples
    }

    pub fn get_hop_samples(&self) -> usize {
        self.hop_samples
    }

    pub fn get_nb_frames_of(&self, nb_samples: usize) -> Option<usize> {
        if self.hop_samples == 0 || nb_samples < self.frame_samples {
            return None;
        }

        Some((nb_samples - self.frame_samples) / self.hop_samples + 1)
    }
}
