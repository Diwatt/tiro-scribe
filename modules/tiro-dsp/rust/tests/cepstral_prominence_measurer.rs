use tiro_dsp::prosody::cepstral_frame_computer::CepstralFrameComputer;
use tiro_dsp::prosody::cepstral_frame_history::CepstralFrameHistory;
use tiro_dsp::prosody::cepstral_prominence_measurer::CepstralProminenceMeasurer;

#[test]
fn measures_a_flat_frame_at_the_peak_edge() {
    let mut history = CepstralFrameHistory::new();
    history.push(0, [1.0; CepstralFrameComputer::NB_BINS]);
    let measurer = CepstralProminenceMeasurer::new(16000.0);

    let prominence = measurer.measure_frame_at(&history, 1, 0);

    assert!((prominence - 0.0).abs() < 1e-12);
}

#[test]
fn floors_a_zero_frame_at_the_prominence_floor() {
    let mut history = CepstralFrameHistory::new();
    history.push(0, [0.0; CepstralFrameComputer::NB_BINS]);
    let measurer = CepstralProminenceMeasurer::new(16000.0);

    let prominence = measurer.measure_frame_at(&history, 1, 0);

    assert!((prominence - 10.0 * 1e-30_f64.log10()).abs() < 1e-6);
}

#[test]
fn returns_the_parabolic_peak_level_for_a_symmetric_peak() {
    let mut flattened = [0.0; CepstralFrameComputer::NB_BINS];
    for bin in 0..CepstralFrameComputer::NB_BINS {
        let distance = (bin as i64 - 100).abs();
        if distance <= 8 {
            flattened[bin] = 9.0 - distance as f64;
        }
    }
    let mut history = CepstralFrameHistory::new();
    history.push(0, flattened);
    let measurer = CepstralProminenceMeasurer::new(16000.0);

    let prominence = measurer.measure_frame_at(&history, 1, 0);

    let expected = 10.0 * (61.0_f64 / 9.0).log10();
    assert!((prominence - expected).abs() < 1e-9);
}
