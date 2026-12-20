use tiro_dsp::prosody::band_energy_accumulator::BandEnergyAccumulator;

#[test]
fn starts_empty() {
    let accumulator = BandEnergyAccumulator::new();

    assert_eq!(accumulator.get_low_power(), 0.0);
    assert_eq!(accumulator.get_high_power(), 0.0);
    assert_eq!(accumulator.get_nb_voiced_frames(), 0);
}

#[test]
fn accumulates_low_band_power() {
    let mut accumulator = BandEnergyAccumulator::new();

    accumulator.add_low_power(0.5);
    accumulator.add_low_power(0.25);

    assert_eq!(accumulator.get_low_power(), 0.75);
}

#[test]
fn accumulates_high_band_power() {
    let mut accumulator = BandEnergyAccumulator::new();

    accumulator.add_high_power(1.0);
    accumulator.add_high_power(2.0);

    assert_eq!(accumulator.get_high_power(), 3.0);
}

#[test]
fn counts_recorded_voiced_frames() {
    let mut accumulator = BandEnergyAccumulator::new();

    accumulator.record_frame();
    accumulator.record_frame();

    assert_eq!(accumulator.get_nb_voiced_frames(), 2);
}
