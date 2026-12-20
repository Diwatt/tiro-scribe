use kaldi_fbank::{CenterPadMode, FbankOptions, WindowType};

use super::mel_frame_extractor::MelFrameExtractor;

/// NeMo buffered log-mel spectrogram on kaldi-fbank's centered framing plus
/// the per-band normalizer.
pub struct NemoLogMelSpectrogram {
    extractor: MelFrameExtractor,
    hop_samples: usize,
    num_bins: usize,
    preemph_coeff: f32,
}

impl NemoLogMelSpectrogram {
    pub const LOG_OFFSET: f32 = 5.960_464_5e-8_f32;
    pub const LOW_FREQ_HZ: f32 = 0.0;
    pub const NORMALIZATION_EPSILON: f64 = 1e-5;

    pub fn new(
        sample_rate_hz: f32,
        num_mel_bins: usize,
        frame_shift_ms: f32,
        frame_length_ms: f32,
        preemph_coeff: f32,
    ) -> Result<Self, String> {
        let num_bins = i32::try_from(num_mel_bins).map_err(|_| "numMelBins is too large".to_string())?;
        let mut options = FbankOptions::default();
        options.frame_opts.samp_freq = sample_rate_hz;
        options.frame_opts.frame_shift_ms = frame_shift_ms;
        options.frame_opts.frame_length_ms = frame_length_ms;
        options.frame_opts.dither = 0.0;
        options.frame_opts.preemph_coeff = preemph_coeff;
        options.frame_opts.remove_dc_offset = false;
        options.frame_opts.window_type = WindowType::Hanning;
        options.frame_opts.round_to_power_of_two = true;
        options.frame_opts.snip_edges = true;
        options.frame_opts.center = true;
        options.frame_opts.center_pad_mode = CenterPadMode::Constant;
        options.mel_opts.num_bins = num_bins;
        options.mel_opts.low_freq = Self::LOW_FREQ_HZ;
        options.mel_opts.high_freq = 0.0;
        options.mel_opts.is_librosa = true;
        options.mel_opts.norm = "slaney".to_string();
        options.mel_opts.use_slaney_mel_scale = true;
        options.use_energy = false;
        options.use_log_fbank = false;
        options.use_power = true;

        let extractor = MelFrameExtractor::new(options)?;
        let hop_samples = extractor.get_hop_samples();
        let bins = extractor.get_num_bins();

        Ok(Self {
            extractor,
            hop_samples,
            num_bins: bins,
            preemph_coeff,
        })
    }

    pub fn extract(&mut self, samples: &[f32]) -> Vec<f32> {
        let mut values = self.extract_unnormalized(samples);
        let nb_frames = values.len() / self.num_bins;
        Self::normalize_per_band(&mut values, nb_frames, self.num_bins);

        values
    }

    pub fn extract_unnormalized(&mut self, samples: &[f32]) -> Vec<f32> {
        let nb_frames = samples.len() / self.hop_samples;
        if nb_frames == 0 {
            return Vec::new();
        }
        let audio = self.apply_preemphasis(samples);
        let mut values = self.extractor.extract_frames(&audio, nb_frames);
        for energy in values.iter_mut() {
            *energy = (*energy + Self::LOG_OFFSET).ln();
        }

        values
    }

    fn normalize_per_band(values: &mut [f32], nb_frames: usize, num_bins: usize) {
        if nb_frames <= 1 {
            return;
        }
        let mut means = vec![0.0_f64; num_bins];
        let mut scales = vec![0.0_f64; num_bins];
        for band in 0..num_bins {
            let mut sum = 0.0_f64;
            for frame_index in 0..nb_frames {
                sum += values[frame_index * num_bins + band] as f64;
            }
            let mean = sum / nb_frames as f64;
            let mut variance_sum = 0.0_f64;
            for frame_index in 0..nb_frames {
                let centered = values[frame_index * num_bins + band] as f64 - mean;
                variance_sum += centered * centered;
            }
            means[band] = mean;
            scales[band] = (variance_sum / (nb_frames - 1) as f64).sqrt() + Self::NORMALIZATION_EPSILON;
        }
        for frame_index in 0..nb_frames {
            for band in 0..num_bins {
                let index = frame_index * num_bins + band;
                values[index] = ((values[index] as f64 - means[band]) / scales[band]) as f32;
            }
        }
    }

    fn apply_preemphasis(&self, samples: &[f32]) -> Vec<f32> {
        let mut audio = samples.to_vec();
        for index in (1..audio.len()).rev() {
            audio[index] = audio[index] - self.preemph_coeff * audio[index - 1];
        }

        audio
    }
}
