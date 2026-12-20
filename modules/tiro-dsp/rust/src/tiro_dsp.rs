use crate::mel::kaldi_mel_filter_bank::KaldiMelFilterBank;
use crate::mel::nemo_log_mel_spectrogram::NemoLogMelSpectrogram;
use crate::mel::MelSpectrogramResult;
use crate::decoded_pcm16::DecodedPcm16;
use crate::decoded_pcm_float32::DecodedPcmFloat32;
use crate::mel_geometry::MelGeometry;
use crate::preemphasis::Preemphasis;
use crate::prosody::high_frequency_energy_analyzer::HighFrequencyEnergyAnalyzer;
use crate::prosody::voice_periodicity_analyzer::VoicePeriodicityAnalyzer;
use crate::sample_rate::SampleRate;
use crate::tiro_dsp_exception::TiroDspException;

/// UniFFI boundary class exposing the shared Rust DSP core to iOS and Android.
#[derive(uniffi::Object)]
pub struct TiroDsp;

#[uniffi::export]
impl TiroDsp {
    #[uniffi::constructor]
    pub fn new() -> Self {
        Self
    }

    /// Normalized NeMo log-mel spectrogram (ASR reference), row-major f32 little-endian.
    pub fn compute_log_mel_spectrogram(
        &self,
        pcm_s16_le: Vec<u8>,
        sample_rate_hz: i64,
        num_mel_bins: i64,
        frame_shift_ms: f64,
        frame_length_ms: f64,
        preemph_coeff: f64,
    ) -> Result<MelSpectrogramResult, TiroDspException> {
        let geometry = MelGeometry::new(sample_rate_hz, num_mel_bins, frame_shift_ms, frame_length_ms)?;
        let preemphasis = Preemphasis::new(preemph_coeff)?;
        let samples = DecodedPcm16::from_little_endian(&pcm_s16_le)?;
        let mut log_mel = NemoLogMelSpectrogram::new(
            geometry.get_sample_rate_hz(),
            geometry.get_num_mel_bins(),
            geometry.get_frame_shift_ms(),
            geometry.get_frame_length_ms(),
            preemphasis.get_coeff(),
        )
        .map_err(|message| TiroDspException::InvalidInput { message })?;
        let values = log_mel.extract(samples.get_samples());
        let num_frames = values.len() / geometry.get_num_mel_bins();

        Ok(MelSpectrogramResult::from_values(
            &values,
            num_frames,
            geometry.get_num_mel_bins(),
        ))
    }

    /// Kaldi-style mel filter bank energies (speaker reference), row-major f32 little-endian.
    pub fn compute_mel_filter_bank(
        &self,
        pcm_s16_le: Vec<u8>,
        sample_rate_hz: i64,
        num_mel_bins: i64,
        frame_shift_ms: f64,
        frame_length_ms: f64,
    ) -> Result<MelSpectrogramResult, TiroDspException> {
        let geometry = MelGeometry::new(sample_rate_hz, num_mel_bins, frame_shift_ms, frame_length_ms)?;
        let samples = DecodedPcm16::from_little_endian(&pcm_s16_le)?;
        let mut filter_bank = KaldiMelFilterBank::new(
            geometry.get_sample_rate_hz(),
            geometry.get_num_mel_bins(),
            geometry.get_frame_shift_ms(),
            geometry.get_frame_length_ms(),
        )
        .map_err(|message| TiroDspException::InvalidInput { message })?;
        let values = filter_bank.extract(samples.get_samples());
        let num_frames = values.len() / geometry.get_num_mel_bins();

        Ok(MelSpectrogramResult::from_values(
            &values,
            num_frames,
            geometry.get_num_mel_bins(),
        ))
    }

    /// LTAS alpha ratio in decibels, or null without a voiced frame.
    pub fn measure_high_frequency_energy_ratio_db(
        &self,
        samples_pcm_f32_le: Vec<u8>,
        sample_rate_hz: i64,
        voiced_flags: Vec<u8>,
    ) -> Result<Option<f64>, TiroDspException> {
        let sample_rate = SampleRate::new(sample_rate_hz)?;
        let samples = DecodedPcmFloat32::from_little_endian(&samples_pcm_f32_le)?;
        let mut analyzer = HighFrequencyEnergyAnalyzer::new(
            samples.get_samples(),
            &voiced_flags,
            sample_rate.get_hz(),
        );

        Ok(analyzer.measure())
    }

    /// Mean smoothed cepstral peak prominence in decibels, or null without a voiced frame.
    pub fn measure_voice_periodicity_db(
        &self,
        samples_pcm_f32_le: Vec<u8>,
        sample_rate_hz: i64,
        has_voiced_frame: bool,
    ) -> Result<Option<f64>, TiroDspException> {
        let sample_rate = SampleRate::new(sample_rate_hz)?;
        let samples = DecodedPcmFloat32::from_little_endian(&samples_pcm_f32_le)?;
        let mut analyzer = VoicePeriodicityAnalyzer::new(
            samples.get_samples(),
            sample_rate.get_hz(),
            has_voiced_frame,
        );

        Ok(analyzer.measure())
    }
}
