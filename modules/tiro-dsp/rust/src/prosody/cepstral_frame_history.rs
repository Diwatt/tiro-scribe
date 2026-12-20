use std::ops::Range;

use super::cepstral_frame_computer::CepstralFrameComputer;

/// Sliding history of flattened cepstral frames with bounded time and
/// quefrency smoothing.
pub struct CepstralFrameHistory {
    frames: Vec<[f64; CepstralFrameComputer::NB_BINS]>,
}

impl CepstralFrameHistory {
    pub const NB_HISTORY_FRAMES: usize = 2 * Self::TIME_SMOOTHING_HALF_WIDTH_FRAMES + 1;
    pub const QUEFRENCY_SMOOTHING_HALF_WIDTH_BINS: i32 = 4;
    pub const TIME_SMOOTHING_HALF_WIDTH_FRAMES: usize = 2;

    pub fn new() -> Self {
        Self {
            frames: vec![[0.0; CepstralFrameComputer::NB_BINS]; Self::NB_HISTORY_FRAMES],
        }
    }

    pub fn get_smoothed_at(&self, bin: i32, frame_index: usize, nb_frames: usize) -> f64 {
        let bin_range = Self::get_bin_range_around(bin);
        let frame_range = Self::get_frame_range_around(frame_index, nb_frames);
        let mut sum = 0.0;
        let mut nb_summed = 0usize;
        for frame in frame_range {
            let values = &self.frames[frame % Self::NB_HISTORY_FRAMES];
            for smoothed_bin in bin_range.clone() {
                sum += values[smoothed_bin];
                nb_summed += 1;
            }
        }
        if nb_summed == 0 {
            return 0.0;
        }

        sum / nb_summed as f64
    }

    pub fn push(&mut self, frame_index: usize, flattened: [f64; CepstralFrameComputer::NB_BINS]) {
        self.frames[frame_index % Self::NB_HISTORY_FRAMES] = flattened;
    }

    fn get_bin_range_around(bin: i32) -> Range<usize> {
        let first_bin = (bin - Self::QUEFRENCY_SMOOTHING_HALF_WIDTH_BINS).max(0) as usize;
        let last_bin_exclusive = (bin + Self::QUEFRENCY_SMOOTHING_HALF_WIDTH_BINS + 1)
            .clamp(0, CepstralFrameComputer::NB_BINS as i32) as usize;

        first_bin..last_bin_exclusive
    }

    fn get_frame_range_around(frame_index: usize, nb_frames: usize) -> Range<usize> {
        let first_frame = frame_index.saturating_sub(Self::TIME_SMOOTHING_HALF_WIDTH_FRAMES);
        let last_frame_exclusive =
            (frame_index + Self::TIME_SMOOTHING_HALF_WIDTH_FRAMES + 1).min(nb_frames);

        first_frame..last_frame_exclusive
    }
}
