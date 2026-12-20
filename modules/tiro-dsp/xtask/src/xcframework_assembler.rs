use std::path::Path;
use std::process::Command;

use crate::command_runner::CommandRunner;
use crate::ios_build::IosBuild;
use crate::module_file_system::ModuleFileSystem;
use crate::module_layout::ModuleLayout;

/// Packages the device and simulator static libraries into TiroDsp.xcframework.
pub struct XcframeworkAssembler {
    layout: ModuleLayout,
    commands: CommandRunner,
    files: ModuleFileSystem,
}

impl XcframeworkAssembler {
    pub fn new(layout: ModuleLayout, commands: CommandRunner, files: ModuleFileSystem) -> Self {
        Self {
            layout,
            commands,
            files,
        }
    }

    pub fn assemble(&self) -> Result<(), String> {
        println!("[tiro-dsp] assembling TiroDsp.xcframework");
        let headers_dir = self.files.create_process_temp_directory("tiro-dsp-headers")?;
        let result = self.package(&headers_dir);
        self.files.remove_directory_quietly(&headers_dir);

        result
    }

    pub fn create_xcodebuild_command(&self, headers_dir: &Path, xcframework_dir: &Path) -> Command {
        let mut command = Command::new("xcodebuild");
        command.current_dir(self.layout.get_module_dir());
        command.arg("-create-xcframework");
        command.arg("-library").arg(
            self.layout
                .get_target_library_of(IosBuild::DEVICE_TARGET),
        );
        command.arg("-headers").arg(headers_dir);
        command.arg("-library").arg(
            self.layout
                .get_target_library_of(IosBuild::SIMULATOR_TARGET),
        );
        command.arg("-headers").arg(headers_dir);
        command.arg("-output").arg(xcframework_dir);
        command
    }

    fn copy_headers_from(&self, generated_dir: &Path, headers_dir: &Path) -> Result<(), String> {
        self.files.copy_file(
            &generated_dir.join("tiro_dspFFI.h"),
            &headers_dir.join("tiro_dspFFI.h"),
            "UniFFI header",
        )?;
        self.files.copy_file(
            &generated_dir.join("tiro_dspFFI.modulemap"),
            &headers_dir.join("module.modulemap"),
            "UniFFI modulemap",
        )
    }

    fn package(&self, headers_dir: &Path) -> Result<(), String> {
        let generated_dir = self.layout.get_ios_generated_dir();
        self.copy_headers_from(&generated_dir, headers_dir)?;
        let xcframework_dir = self.layout.get_xcframework_dir();
        self.files.remove_directory_if_exists(&xcframework_dir)?;

        self.commands
            .run(self.create_xcodebuild_command(headers_dir, &xcframework_dir))
    }
}
