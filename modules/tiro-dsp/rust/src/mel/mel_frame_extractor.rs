use kaldi_fbank::{extract_window, FbankComputer, FbankOptions, FeatureWindowFunction, FrameExtractionOptions};

/// Extracts raw mel feature frames through kaldi-fbank's FbankComputer,
/// reusing its FFT plan, mel banks and scratch buffers across frames.
pub struct MelFrameExtractor {
    computer: FbankComputer,
    frame_opts: FrameExtractionOptions,
    window_function: FeatureWindowFunction,
    window: Vec<f32>,
    feature: Vec<f32>,
}

impl MelFrameExtractor {
    pub fn new(options: FbankOptions) -> Result<Self, String> {
        let frame_opts = options.frame_opts.clone();
        if frame_opts.window_size() <= 0 || frame_opts.window_shift() <= 0 {
            return Err("frame geometry yields an empty window or hop".to_string());
        }
        if options.mel_opts.num_bins < 3 {
            return Err("numMelBins must be at least 3".to_string());
        }
        if frame_opts.padded_window_size() < 4 {
            return Err("frame geometry yields an fft size below 4".to_string());
        }
        let window_function = FeatureWindowFunction::from_frame_opts(&frame_opts);
        let padded = frame_opts.padded_window_size() as usize;
        let computer = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| FbankComputer::new(options)))
            .map_err(|_| "mel filter bank geometry is invalid".to_string())?;
        let dim = computer.dim() as usize;

        Ok(Self {
            computer,
            frame_opts,
            window_function,
            window: vec![0.0_f32; padded],
            feature: vec![0.0_f32; dim],
        })
    }

    pub fn extract_frames(&mut self, samples: &[f32], nb_frames: usize) -> Vec<f32> {
        if nb_frames == 0 || samples.is_empty() {
            return Vec::new();
        }
        let num_bins = self.get_num_bins();
        let mut features = vec![0.0_f32; nb_frames * num_bins];
        for frame_index in 0..nb_frames {
            extract_window(
                0,
                samples,
                frame_index as i32,
                &self.frame_opts,
                &self.window_function,
                &mut self.window,
                None,
            );
            self.computer.compute(0.0, 1.0, &mut self.window, &mut self.feature);
            let row = &mut features[frame_index * num_bins..(frame_index + 1) * num_bins];
            row.copy_from_slice(&self.feature);
        }

        features
    }

    pub fn get_hop_samples(&self) -> usize {
        self.frame_opts.window_shift() as usize
    }

    pub fn get_num_bins(&self) -> usize {
        self.computer.dim() as usize
    }

    pub fn get_window_samples(&self) -> usize {
        self.frame_opts.window_size() as usize
    }
}
