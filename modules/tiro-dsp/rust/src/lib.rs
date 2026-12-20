mod decoded_pcm16;
mod decoded_pcm_float32;
pub mod mel;
mod mel_geometry;
mod preemphasis;
pub mod prosody;
mod sample_rate;
mod tiro_dsp;
mod tiro_dsp_exception;

pub use tiro_dsp::TiroDsp;
pub use tiro_dsp_exception::TiroDspException;

uniffi::setup_scaffolding!();
