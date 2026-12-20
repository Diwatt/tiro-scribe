use tiro_dsp::prosody::theil_sen_trend::TheilSenTrend;

#[test]
fn recovers_a_linear_trend() {
    let sample_rate_hz = 16000.0;
    let nb_bins = 513;
    let mut decibels = vec![0.0; nb_bins];
    for (bin, value) in decibels.iter_mut().enumerate() {
        *value = 2.0 + 3.0 * bin as f64 / sample_rate_hz;
    }
    let mut trend = TheilSenTrend::new(sample_rate_hz, nb_bins);

    trend.fit(&decibels);

    for bin in [0usize, 100, 256, 512] {
        let expected = 2.0 + 3.0 * bin as f64 / sample_rate_hz;
        assert!((trend.get_trend_at(bin) - expected).abs() < 1e-9, "bin {bin}");
    }
}

#[test]
fn returns_zero_when_there_are_no_trend_points() {
    let mut trend = TheilSenTrend::new(16000.0, 8);

    trend.fit(&[]);

    assert_eq!(trend.get_trend_at(0), 0.0);
}

#[test]
fn averages_the_two_residuals_when_the_slope_is_undefined() {
    let mut decibels = vec![0.0; 25];
    decibels[16] = 4.0;
    decibels[24] = 8.0;
    let mut trend = TheilSenTrend::new(16000.0, 25);

    trend.fit(&decibels);

    assert_eq!(trend.get_trend_at(0), 6.0);
}
