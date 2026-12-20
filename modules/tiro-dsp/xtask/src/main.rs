mod dsp_build;

use std::process::ExitCode;

use dsp_build::DspBuild;

fn main() -> ExitCode {
    match DspBuild::from_environment().and_then(|build| build.run()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("[tiro-dsp] error: {message}");
            ExitCode::FAILURE
        }
    }
}
