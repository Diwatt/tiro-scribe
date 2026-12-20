use tiro_dsp::prosody::cepstral_frame_computer::CepstralFrameComputer;
use tiro_dsp::prosody::cepstral_frame_history::CepstralFrameHistory;

#[test]
fn averages_a_constant_history_to_that_constant() {
    let mut history = CepstralFrameHistory::new();
    history.push(0, [2.0; CepstralFrameComputer::NB_BINS]);

    assert_eq!(history.get_smoothed_at(100, 0, 1), 2.0);
}

#[test]
fn averages_neighbouring_frames() {
    let mut history = CepstralFrameHistory::new();
    history.push(0, [3.0; CepstralFrameComputer::NB_BINS]);
    history.push(1, [5.0; CepstralFrameComputer::NB_BINS]);

    assert_eq!(history.get_smoothed_at(100, 0, 2), 4.0);
}

#[test]
fn returns_zero_for_a_bin_outside_the_spectrum() {
    let mut history = CepstralFrameHistory::new();
    history.push(0, [2.0; CepstralFrameComputer::NB_BINS]);

    assert_eq!(history.get_smoothed_at(-100, 0, 1), 0.0);
}

#[test]
fn returns_zero_when_no_frame_is_considered() {
    let mut history = CepstralFrameHistory::new();
    history.push(0, [2.0; CepstralFrameComputer::NB_BINS]);

    assert_eq!(history.get_smoothed_at(100, 0, 0), 0.0);
}

#[test]
fn wraps_over_older_frames_in_the_history_ring() {
    let mut history = CepstralFrameHistory::new();
    history.push(CepstralFrameHistory::NB_HISTORY_FRAMES, [7.0; CepstralFrameComputer::NB_BINS]);

    assert_eq!(history.get_smoothed_at(100, 0, 1), 7.0);
}
