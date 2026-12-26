use std::env;
use std::process::ExitCode;

use tiro_dsp_xtask::dsp_build::{BuildScope, DspBuild};

fn main() -> ExitCode {
    let scope = if env::args().any(|argument| argument == "--ios-only") {
        BuildScope::IosOnly
    } else {
        BuildScope::All
    };
    match DspBuild::from_environment_for(scope).and_then(|build| build.run()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("[tiro-dsp] error: {message}");
            ExitCode::FAILURE
        }
    }
}
