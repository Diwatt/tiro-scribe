use tiro_dsp::TiroDspException;

#[test]
fn displays_the_invalid_input_message() {
    let error = TiroDspException::InvalidInput {
        detail: "sampleRateHz must be positive".to_string(),
    };

    assert_eq!(error.to_string(), "sampleRateHz must be positive");
}

#[test]
fn implements_the_standard_error_trait() {
    let error = TiroDspException::InvalidInput {
        detail: "detail".to_string(),
    };
    let boxed: Box<dyn std::error::Error> = Box::new(error);

    assert_eq!(boxed.to_string(), "detail");
}
