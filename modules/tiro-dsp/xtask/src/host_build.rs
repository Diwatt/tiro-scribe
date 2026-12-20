use std::process::Command;

use crate::command_runner::CommandRunner;
use crate::module_layout::ModuleLayout;

/// Builds the host library and the uniffi-bindgen binary that generates bindings.
pub struct HostBuild {
    layout: ModuleLayout,
    commands: CommandRunner,
}

impl HostBuild {
    pub const BINDGEN_ARGUMENTS: [&str; 6] = [
        "build",
        "--release",
        "--features",
        "cli",
        "--bin",
        "uniffi-bindgen",
    ];
    pub const LIBRARY_ARGUMENTS: [&str; 5] = ["build", "--release", "--lib", "--features", "cli"];

    pub fn new(layout: ModuleLayout, commands: CommandRunner) -> Self {
        Self { layout, commands }
    }

    pub fn build(&self) -> Result<(), String> {
        println!("[tiro-dsp] building host library + uniffi-bindgen");
        self.commands.run(self.create_library_command())?;

        self.commands.run(self.create_bindgen_command())
    }

    pub fn create_bindgen_command(&self) -> Command {
        let mut command = CommandRunner::create_cargo_command(self.layout.get_rust_dir());
        command.args(Self::BINDGEN_ARGUMENTS);
        command
    }

    pub fn create_library_command(&self) -> Command {
        let mut command = CommandRunner::create_cargo_command(self.layout.get_rust_dir());
        command.args(Self::LIBRARY_ARGUMENTS);
        command
    }
}
