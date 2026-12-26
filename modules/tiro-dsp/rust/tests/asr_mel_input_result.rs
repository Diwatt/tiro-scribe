use tiro_dsp::mel::AsrMelInput;
use tiro_dsp::mel::AsrMelInputResult;

#[test]
fn encodes_the_mel_input_as_little_endian_f32_bytes() {
    let mut values = vec![0.0_f32; AsrMelInput::NUM_FRAMES * AsrMelInput::NUM_MEL_BINS];
    values[0] = 1.5;
    values[1] = -2.25;
    let mel_input = AsrMelInput::new(values, 3).expect("valid mel input");

    let result = AsrMelInputResult::from_input(&mel_input);

    assert_eq!(result.num_frames, 2800);
    assert_eq!(result.num_mel_bins, 128);
    assert_eq!(result.real_frames, 3);
    assert_eq!(
        result.data_f32_le.len(),
        AsrMelInput::NUM_FRAMES * AsrMelInput::NUM_MEL_BINS * 4
    );
    assert_eq!(
        f32::from_le_bytes(result.data_f32_le[0..4].try_into().expect("first value")),
        1.5
    );
    assert_eq!(
        f32::from_le_bytes(result.data_f32_le[4..8].try_into().expect("second value")),
        -2.25
    );
}
