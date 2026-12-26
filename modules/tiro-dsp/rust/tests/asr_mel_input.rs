use tiro_dsp::mel::AsrMelInput;
use tiro_dsp::TiroDspException;

fn valid_values() -> Vec<f32> {
    vec![0.25_f32; AsrMelInput::NUM_FRAMES * AsrMelInput::NUM_MEL_BINS]
}

#[test]
fn exposes_the_frozen_shape_and_the_real_frame_count() {
    let mel_input = AsrMelInput::new(valid_values(), 100).expect("valid mel input");

    assert_eq!(mel_input.get_num_frames(), 2800);
    assert_eq!(mel_input.get_num_mel_bins(), 128);
    assert_eq!(mel_input.get_real_frames(), 100);
    assert_eq!(mel_input.get_values().len(), 2800 * 128);
}

#[test]
fn rejects_values_that_do_not_fill_the_frozen_input() {
    let error = AsrMelInput::new(vec![0.0_f32; 128], 1)
        .err()
        .expect("short mel input is rejected");

    assert!(matches!(
        error,
        TiroDspException::InvalidInput { detail } if detail.contains("mel input must hold")
    ));
}

#[test]
fn rejects_a_real_frame_count_above_the_frozen_input() {
    let error = AsrMelInput::new(valid_values(), AsrMelInput::NUM_FRAMES + 1)
        .err()
        .expect("oversized real frame count is rejected");

    assert!(matches!(
        error,
        TiroDspException::InvalidInput { detail } if detail.contains("realFrames must not exceed")
    ));
}
