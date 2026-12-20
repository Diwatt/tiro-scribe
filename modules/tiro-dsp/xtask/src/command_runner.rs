use std::path::Path;
use std::process::Command;

/// Runs external build commands with the tiro-dsp log prefix and error mapping.
#[derive(Clone, Copy)]
pub struct CommandRunner;

impl CommandRunner {
    pub fn create_cargo_command(rust_dir: &Path) -> Command {
        let mut command = Command::new("cargo");
        command.current_dir(rust_dir);
        command
    }

    pub fn run(&self, mut command: Command) -> Result<(), String> {
        println!("[tiro-dsp] running {command:?}");
        let status = command
            .status()
            .map_err(|error| format!("cannot run {command:?}: {error}"))?;
        if !status.success() {
            return Err(format!("command failed with {status}: {command:?}"));
        }

        Ok(())
    }

    pub fn run_cargo(&self, rust_dir: &Path, arguments: &[&str]) -> Result<(), String> {
        let mut command = Self::create_cargo_command(rust_dir);
        command.args(arguments);
        self.run(command)
    }
}
