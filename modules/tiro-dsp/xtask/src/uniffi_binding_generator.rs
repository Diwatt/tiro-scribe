use std::path::Path;
use std::process::Command;

use crate::command_runner::CommandRunner;
use crate::module_file_system::ModuleFileSystem;
use crate::module_layout::ModuleLayout;

/// Regenerates the UniFFI Swift and Kotlin bindings from the host library.
pub struct UniffiBindingGenerator {
    layout: ModuleLayout,
    commands: CommandRunner,
    files: ModuleFileSystem,
}

impl UniffiBindingGenerator {
    pub fn new(layout: ModuleLayout, commands: CommandRunner, files: ModuleFileSystem) -> Self {
        Self {
            layout,
            commands,
            files,
        }
    }

    pub fn create_language_command(
        &self,
        language: &str,
        extra_arguments: &[&str],
        output_dir: &Path,
    ) -> Command {
        let mut command = Command::new(self.layout.get_bindgen_binary());
        command.current_dir(self.layout.get_rust_dir());
        command
            .arg("generate")
            .arg("--library")
            .arg(self.layout.get_host_library())
            .arg("--language")
            .arg(language);
        command.args(extra_arguments);
        command.arg("--out-dir").arg(output_dir);
        command
    }

    pub fn generate(&self) -> Result<(), String> {
        println!("[tiro-dsp] generating UniFFI Swift and Kotlin bindings");
        let generated_dir = self.layout.get_ios_generated_dir();
        self.files.create_directory(&generated_dir)?;
        self.commands.run(self.create_language_command("swift", &[], &generated_dir))?;
        let kotlin_dir = self.layout.get_android_java_dir();
        self.files.create_directory(&kotlin_dir)?;

        self.commands.run(self.create_language_command("kotlin", &["--no-format"], &kotlin_dir))
    }
}
