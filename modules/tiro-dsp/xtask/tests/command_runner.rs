use std::path::Path;
use std::process::Command;

use tiro_dsp_xtask::command_runner::CommandRunner;

#[test]
fn creates_a_cargo_command_in_the_rust_directory() {
    let command = CommandRunner::create_cargo_command(Path::new("/tiro/rust"));

    assert_eq!(command.get_program(), "cargo");
    assert_eq!(command.get_current_dir(), Some(Path::new("/tiro/rust")));
}

#[test]
fn succeeds_for_a_zero_exit_command() {
    let runner = CommandRunner;
    let mut command = Command::new("sh");
    command.args(["-c", "exit 0"]);

    runner.run(command).expect("zero exit succeeds");
}

#[test]
fn reports_a_non_zero_exit_command() {
    let runner = CommandRunner;
    let mut command = Command::new("sh");
    command.args(["-c", "exit 3"]);

    let error = runner.run(command).err().expect("non-zero exit fails");

    assert!(error.starts_with("command failed with "));
}

#[test]
fn reports_a_missing_program() {
    let runner = CommandRunner;
    let command = Command::new("tiro-dsp-definitely-missing-binary");

    let error = runner.run(command).err().expect("missing program fails");

    assert!(error.starts_with("cannot run "));
}

#[test]
fn runs_cargo_with_the_given_arguments() {
    let runner = CommandRunner;

    runner
        .run_cargo(Path::new(env!("CARGO_MANIFEST_DIR")), &["--version"])
        .expect("cargo --version succeeds");
}
