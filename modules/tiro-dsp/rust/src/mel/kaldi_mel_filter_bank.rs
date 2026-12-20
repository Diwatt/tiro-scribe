use kaldi_fbank::{FbankOptions, WindowType};

use super::mel_frame_extractor::MelFrameExtractor;

/// Kaldi-style mel filter bank energies (Povey window, DC removal,
/// preemphasis, log mel energies) built on the kaldi-fbank crate.
pub struct KaldiMelFilterBank {
    extractor: MelFrameExtractor,
    window_samples: usize,
    hop_samples: usize,
}

impl KaldiMelFilterBank {
    pub const LOW_FREQ_HZ: f32 = 20.0;
    pub const PREEMPH_COEFF: f32 = 0.97;

    pub fn new(
        sample_rate_hz: f32,
        num_mel_bins: usize,
        frame_shift_ms: f32,
        frame_length_ms: f32,
    ) -> Result<Self, String> {
        let num_bins = i32::try_from(num_mel_bins).map_err(|_| "numMelBins is too large".to_string())?;
        let mut options = FbankOptions::default();
        options.frame_opts.samp_freq = sample_rate_hz;
        options.frame_opts.frame_shift_ms = frame_shift_ms;
        options.frame_opts.frame_length_ms = frame_length_ms;
        options.frame_opts.dither = 0.0;
        options.frame_opts.preemph_coeff = Self::PREEMPH_COEFF;
        options.frame_opts.remove_dc_offset = true;
        options.frame_opts.window_type = WindowType::Povey;
        options.frame_opts.round_to_power_of_two = true;
        options.frame_opts.snip_edges = true;
        options.frame_opts.center = false;
        options.mel_opts.num_bins = num_bins;
        options.mel_opts.low_freq = Self::LOW_FREQ_HZ;
        options.mel_opts.high_freq = 0.0;
        options.mel_opts.is_librosa = false;
        options.use_energy = false;
        options.use_log_fbank = true;
        options.use_power = true;

        let extractor = MelFrameExtractor::new(options)?;
        let window_samples = extractor.get_window_samples();
        let hop_samples = extractor.get_hop_samples();

        Ok(Self {
            extractor,
            window_samples,
            hop_samples,
        })
    }

    pub fn extract(&mut self, samples: &[f32]) -> Vec<f32> {
        if samples.len() < self.window_samples {
            return Vec::new();
        }
        let nb_frames = 1 + (samples.len() - self.window_samples) / self.hop_samples;

        self.extractor.extract_frames(samples, nb_frames)
    }
}
