mod test_fixture;

use tiro_dsp::parakeet::AsrTimedText;
use tiro_dsp::prosody::high_frequency_energy_analyzer::HighFrequencyEnergyAnalyzer;
use tiro_dsp::prosody::voice_periodicity_analyzer::VoicePeriodicityAnalyzer;
use tiro_dsp::{TiroDsp, TiroDspException};
use test_fixture::TestFixture;

#[test]
fn compute_mel_filter_bank_returns_little_endian_frames() {
    let pcm16 = TestFixture::synthesize_sinusoid_pcm16(440.0, 10000.0, 1600, 16000.0);
    let bytes = TestFixture::encode_pcm16_bytes(&pcm16);
    let dsp = TiroDsp::new();

    let filter_bank = dsp
        .compute_mel_filter_bank(bytes, 16000, 80, 10.0, 25.0)
        .expect("filter bank");

    assert_eq!(filter_bank.num_frames, 1 + (1600 - 400) / 160);
    assert_eq!(filter_bank.num_mel_bins, 80);
    assert_eq!(
        filter_bank.data_f32_le.len() as u32,
        filter_bank.num_frames * filter_bank.num_mel_bins * 4
    );
}

#[test]
fn compute_log_mel_spectrogram_returns_little_endian_frames() {
    let pcm16 = TestFixture::synthesize_sinusoid_pcm16(440.0, 10000.0, 1600, 16000.0);
    let bytes = TestFixture::encode_pcm16_bytes(&pcm16);
    let dsp = TiroDsp::new();

    let log_mel = dsp
        .compute_log_mel_spectrogram(bytes, 16000, 128, 10.0, 25.0, 0.97)
        .expect("log-mel");

    assert_eq!(log_mel.num_frames, 10);
    assert_eq!(log_mel.num_mel_bins, 128);
    assert_eq!(
        log_mel.data_f32_le.len() as u32,
        log_mel.num_frames * log_mel.num_mel_bins * 4
    );
    for chunk in log_mel.data_f32_le.chunks_exact(4) {
        let value = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        assert!(value.is_finite());
    }
}

#[test]
fn compute_mel_filter_bank_rejects_invalid_input() {
    let dsp = TiroDsp::new();
    let valid = TestFixture::encode_pcm16_bytes(&[1000_i16; 400]);

    assert!(matches!(
        dsp.compute_mel_filter_bank(Vec::new(), 16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(vec![0, 1, 2], 16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 0, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), -16000, 80, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, 2, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, -1, 10.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_mel_filter_bank(valid.clone(), 16000, 80, 0.0, 25.0),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_log_mel_spectrogram(valid, 16000, 128, 10.0, 25.0, 1.5),
        Err(TiroDspException::InvalidInput { .. })
    ));
}

#[test]
fn prosody_entry_points_validate_their_inputs() {
    let dsp = TiroDsp::new();
    let invalid_bytes = dsp.measure_voice_periodicity_db(vec![1, 2, 3], 16000, true);
    let zero_rate = dsp.measure_voice_periodicity_db(vec![0; 4], 0, true);
    let negative_rate = dsp.measure_voice_periodicity_db(vec![0; 4], -16000, true);
    let high_frequency_zero_rate = dsp.measure_high_frequency_energy_ratio_db(vec![0; 4], 0, vec![1]);

    assert!(invalid_bytes.is_err());
    assert!(zero_rate.is_err());
    assert!(negative_rate.is_err());
    assert!(high_frequency_zero_rate.is_err());
}

#[test]
fn prosody_entry_points_measure_the_same_samples_as_the_core() {
    let dsp = TiroDsp::new();
    let encoded = TestFixture::encode_f32_bytes(&TestFixture::synthesize_harmonic(1.0, 16000.0));
    let samples = TestFixture::decode_f32_bytes(&encoded);
    let flags = vec![1_u8; 200];
    let mut periodicity_analyzer = VoicePeriodicityAnalyzer::new(&samples, 16000.0, true);
    let mut high_frequency_analyzer = HighFrequencyEnergyAnalyzer::new(&samples, &flags, 16000.0);

    let periodicity = dsp
        .measure_voice_periodicity_db(encoded.clone(), 16000, true)
        .expect("valid input");
    let high_frequency = dsp
        .measure_high_frequency_energy_ratio_db(encoded, 16000, flags.clone())
        .expect("valid input");

    assert_eq!(periodicity, periodicity_analyzer.measure());
    assert_eq!(high_frequency, high_frequency_analyzer.measure());
}

#[test]
fn pick_next_whisper_token_picks_from_the_raw_score_bytes() {
    let dsp = TiroDsp::new();
    let mut scores = vec![0.0_f32; 51_866];
    scores[400] = 12.0;
    let mut score_bytes = Vec::with_capacity(scores.len() * 4);
    for score in &scores {
        score_bytes.extend_from_slice(&score.to_le_bytes());
    }
    let rule = tiro_dsp::whisper::TokenRule {
        eos_id: 50_257,
        no_timestamps_id: 50_364,
        timestamp_begin_id: 50_365,
        max_initial_timestamp_index: 50,
        suppress_tokens: vec![1, 2],
        begin_suppress_tokens: vec![220, 50_257],
    };
    let grammar_state = tiro_dsp::whisper::GrammarState {
        last_is_timestamp: false,
        penultimate_is_timestamp: true,
        last_timestamp_id: -1,
        is_first_generated_step: false,
        has_timestamps: true,
    };

    let pick = dsp
        .pick_next_whisper_token(&score_bytes, 51_866, rule, grammar_state)
        .expect("valid pick");

    assert_eq!(pick.token_id, 400);
    assert!(pick.log_probability < 0.0);
}

#[test]
fn pick_next_whisper_token_validates_its_inputs() {
    let dsp = TiroDsp::new();
    let rule = tiro_dsp::whisper::TokenRule {
        eos_id: 50_257,
        no_timestamps_id: 50_364,
        timestamp_begin_id: 50_365,
        max_initial_timestamp_index: 50,
        suppress_tokens: Vec::new(),
        begin_suppress_tokens: Vec::new(),
    };
    let grammar_state = tiro_dsp::whisper::GrammarState {
        last_is_timestamp: false,
        penultimate_is_timestamp: true,
        last_timestamp_id: -1,
        is_first_generated_step: false,
        has_timestamps: true,
    };

    assert!(matches!(
        dsp.pick_next_whisper_token(&[0, 1, 2], 1, rule.clone(), grammar_state),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.pick_next_whisper_token(&[0; 4], -1, rule, grammar_state),
        Err(TiroDspException::InvalidInput { .. })
    ));
}

#[test]
fn prepare_asr_input_conditions_and_pads_the_take() {
    let dsp = TiroDsp::new();
    let input: Vec<f32> = (0..16).map(|index| 0.01 * (index as f32 * 0.7).sin()).collect();
    let mut input_bytes = Vec::with_capacity(input.len() * 4);
    for sample in &input {
        input_bytes.extend_from_slice(&sample.to_le_bytes());
    }

    let prepared = dsp.prepare_asr_input(&input_bytes, 32).expect("prepared");

    assert_eq!(prepared.len(), 32 * 4);
    let first = f32::from_le_bytes([prepared[0], prepared[1], prepared[2], prepared[3]]);
    let padded = f32::from_le_bytes([prepared[16 * 4], prepared[16 * 4 + 1], prepared[16 * 4 + 2], prepared[16 * 4 + 3]]);
    let peak = (0..16)
        .map(|index| {
            let offset = index * 4;
            f32::from_le_bytes([
                prepared[offset],
                prepared[offset + 1],
                prepared[offset + 2],
                prepared[offset + 3],
            ])
            .abs()
        })
        .fold(0.0_f32, f32::max);
    assert!(first != 0.0);
    assert!(peak > 0.01);
    assert_eq!(padded, 0.0);
}

#[test]
fn prepare_asr_input_validates_its_inputs() {
    let dsp = TiroDsp::new();

    assert!(matches!(
        dsp.prepare_asr_input(&[0, 1, 2], 16),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.prepare_asr_input(&[0; 4], 0),
        Err(TiroDspException::InvalidInput { .. })
    ));
}

#[test]
fn compute_asr_mel_input_returns_the_zero_padded_frames() {
    let pcm16 = TestFixture::synthesize_sinusoid_pcm16(440.0, 10000.0, 1600, 16000.0);
    let bytes = TestFixture::encode_pcm16_bytes(&pcm16);
    let dsp = TiroDsp::new();

    let mel_input = dsp.compute_asr_mel_input(bytes).expect("mel input");

    assert_eq!(mel_input.num_frames, 2800);
    assert_eq!(mel_input.num_mel_bins, 128);
    assert_eq!(mel_input.real_frames, 10);
    assert_eq!(mel_input.data_f32_le.len(), 2800 * 128 * 4);
    let first_value = f32::from_le_bytes(mel_input.data_f32_le[0..4].try_into().expect("first value"));
    assert!(first_value.is_finite());
    let padding_offset = 10 * 128 * 4;
    let padding_value = f32::from_le_bytes(
        mel_input.data_f32_le[padding_offset..padding_offset + 4]
            .try_into()
            .expect("padding value"),
    );
    assert_eq!(padding_value, 0.0);
}

#[test]
fn compute_asr_mel_input_rejects_invalid_pcm() {
    let dsp = TiroDsp::new();

    assert!(matches!(
        dsp.compute_asr_mel_input(Vec::new()),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.compute_asr_mel_input(vec![0, 1, 2]),
        Err(TiroDspException::InvalidInput { .. })
    ));
}

#[test]
fn build_asr_turns_assembles_words_and_turns() {
    let dsp = TiroDsp::new();
    let pieces = vec!["▁Grosse".to_string(), "▁dépression".to_string(), ".".to_string()];

    let result = dsp.build_asr_turns(pieces, vec![0, 8, 10]).expect("valid tokens");

    assert_eq!(
        result.words,
        vec![
            AsrTimedText {
                text: "Grosse".to_string(),
                start_ms: 0,
                end_ms: 80,
            },
            AsrTimedText {
                text: "dépression.".to_string(),
                start_ms: 640,
                end_ms: 880,
            },
        ]
    );
    assert_eq!(
        result.turns,
        vec![
            AsrTimedText {
                text: "Grosse".to_string(),
                start_ms: 0,
                end_ms: 80,
            },
            AsrTimedText {
                text: "dépression.".to_string(),
                start_ms: 640,
                end_ms: 880,
            },
        ]
    );
}

#[test]
fn build_asr_turns_rejects_invalid_token_inputs() {
    let dsp = TiroDsp::new();

    assert!(matches!(
        dsp.build_asr_turns(vec!["▁Grosse".to_string()], vec![0, 1]),
        Err(TiroDspException::InvalidInput { .. })
    ));
    assert!(matches!(
        dsp.build_asr_turns(vec!["▁Grosse".to_string()], vec![-1]),
        Err(TiroDspException::InvalidInput { .. })
    ));
}
