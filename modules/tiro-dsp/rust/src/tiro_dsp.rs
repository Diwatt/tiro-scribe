use crate::decoded_pcm16::DecodedPcm16;
use crate::decoded_pcm_float32::DecodedPcmFloat32;
use crate::diarize::two_voice_clusterer::TwoVoiceClusterer;
use crate::diarize::voiceprint_matrix::VoiceprintMatrix;
use crate::mel::asr_mel_input_extractor::AsrMelInputExtractor;
use crate::mel::kaldi_mel_filter_bank::KaldiMelFilterBank;
use crate::mel::nemo_log_mel_spectrogram::NemoLogMelSpectrogram;
use crate::mel::AsrMelInputResult;
use crate::mel::MelSpectrogramResult;
use crate::mel_geometry::MelGeometry;
use crate::parakeet::asr_turn_splitter::AsrTurnSplitter;
use crate::parakeet::asr_turn_result::AsrTurnResult;
use crate::parakeet::tdt_word_aligner::TdtWordAligner;
use crate::preemphasis::Preemphasis;
use crate::prosody::high_frequency_energy_analyzer::HighFrequencyEnergyAnalyzer;
use crate::prosody::voice_periodicity_analyzer::VoicePeriodicityAnalyzer;
use crate::sample_rate::SampleRate;
use crate::tiro_dsp_exception::TiroDspException;
use crate::whisper::asr_waveform_preparer::AsrWaveformPreparer;
use crate::whisper::decoding::chosen_token::ChosenToken;
use crate::whisper::decoding::grammar_state::GrammarState;
use crate::whisper::decoding::next_token_picker::NextTokenPicker;
use crate::whisper::decoding::next_token_score_vector::NextTokenScoreVector;
use crate::whisper::decoding::token_rule::TokenRule;

/// UniFFI boundary class exposing the shared Rust DSP core to iOS and Android.
#[derive(uniffi::Object)]
pub struct TiroDsp;

#[uniffi::export]
impl TiroDsp {
    #[uniffi::constructor]
    pub fn new() -> Self {
        Self
    }

    /// Diarization primitive: splits the voiceprints into two voices and
    /// returns 0 or 1 per vector, in input order, with the reference tie-break.
    pub fn split_voiceprints_in_two_voices(
        &self,
        vectors_f64_le: &[u8],
        dimension: i64,
    ) -> Result<Vec<u8>, TiroDspException> {
        let matrix = VoiceprintMatrix::from_little_endian(vectors_f64_le, dimension)?;
        let clusterer = TwoVoiceClusterer::new();

        Ok(clusterer.cluster_sides(&matrix))
    }

    /// Rebuilds word timings on the TDT 80 ms grid and groups them into turns
    /// split on a 500 ms pause or sentence-ending punctuation.
    pub fn build_asr_turns(
        &self,
        token_pieces: Vec<String>,
        frame_indexes: Vec<i64>,
    ) -> Result<AsrTurnResult, TiroDspException> {
        let aligner = TdtWordAligner::new();
        let words = aligner.align(&token_pieces, &frame_indexes)?;
        let splitter = AsrTurnSplitter::new();
        let turns = splitter.split(&words);

        Ok(AsrTurnResult { words, turns })
    }

    /// Parakeet encoder mel input (NeMo log-mel variant A): per-band
    /// normalized on the real frames, then zero-padded to 2800 frames.
    pub fn compute_asr_mel_input(&self, pcm_s16_le: Vec<u8>) -> Result<AsrMelInputResult, TiroDspException> {
        let samples = DecodedPcm16::from_little_endian(&pcm_s16_le)?;
        let mut extractor = AsrMelInputExtractor::new()?;
        let mel_input = extractor.extract(samples.get_samples())?;

        Ok(AsrMelInputResult::from_input(&mel_input))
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
        .map_err(|detail| TiroDspException::InvalidInput { detail })?;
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
        .map_err(|detail| TiroDspException::InvalidInput { detail })?;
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

    /// Picks the next Whisper token from the raw scores (little-endian f32 bytes)
    /// and returns the token with its exact log-probability.
    pub fn pick_next_whisper_token(
        &self,
        scores_f32_le: &[u8],
        nb_scores: i64,
        rule: TokenRule,
        grammar_state: GrammarState,
    ) -> Result<ChosenToken, TiroDspException> {
        let nb_tokens = usize::try_from(nb_scores).map_err(|_| TiroDspException::InvalidInput {
            detail: "nbScores must be positive".to_string(),
        })?;
        let scores = NextTokenScoreVector::from_little_endian(scores_f32_le, nb_tokens)?;

        NextTokenPicker::from_rule(&rule)?.pick(&scores, &grammar_state)
    }

    /// Conditions the samples handed to Whisper (little-endian f32 bytes):
    /// level toward -20 dBFS, soft knee, padding to the frozen segment and range check.
    pub fn prepare_asr_input(
        &self,
        samples_f32_le: &[u8],
        target_sample_count: i64,
    ) -> Result<Vec<u8>, TiroDspException> {
        AsrWaveformPreparer::new(target_sample_count)?.prepare(samples_f32_le)
    }
}
