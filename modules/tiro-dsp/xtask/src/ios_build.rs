use std::process::Command;

use crate::command_runner::CommandRunner;
use crate::module_layout::ModuleLayout;

/// Builds the two iOS static library slices the xcframework packages.
pub struct IosBuild {
    layout: ModuleLayout,
    commands: CommandRunner,
}

impl IosBuild {
    pub const DEVICE_TARGET: &str = "aarch64-apple-ios";
    pub const SIMULATOR_TARGET: &str = "aarch64-apple-ios-sim";
    pub const TARGETS: [&str; 2] = [Self::DEVICE_TARGET, Self::SIMULATOR_TARGET];

    pub fn new(layout: ModuleLayout, commands: CommandRunner) -> Self {
        Self { layout, commands }
    }

    pub fn build(&self) -> Result<(), String> {
        for target in Self::TARGETS {
            println!("[tiro-dsp] building {target}");
            self.commands.run(self.create_target_command(target))?;
        }

        Ok(())
    }

    pub fn create_target_command(&self, target: &str) -> Command {
        let mut command = CommandRunner::create_cargo_command(self.layout.get_rust_dir());
        command
            .args(["build", "--release", "--lib", "--target"])
            .arg(target);
        command
    }
}
