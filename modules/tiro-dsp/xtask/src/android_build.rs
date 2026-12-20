use std::process::Command;

use crate::android_ndk_home::AndroidNdkHome;
use crate::command_runner::CommandRunner;
use crate::module_layout::ModuleLayout;

/// Builds the arm64-v8a Android library through cargo-ndk.
pub struct AndroidBuild {
    layout: ModuleLayout,
    commands: CommandRunner,
    ndk_home: AndroidNdkHome,
}

impl AndroidBuild {
    pub const ANDROID_ABI: &str = "arm64-v8a";

    pub fn new(layout: ModuleLayout, commands: CommandRunner, ndk_home: AndroidNdkHome) -> Self {
        Self {
            layout,
            commands,
            ndk_home,
        }
    }

    pub fn build(&self) -> Result<(), String> {
        println!("[tiro-dsp] building aarch64-linux-android (arm64-v8a)");
        self.commands.run(self.create_build_command())
    }

    pub fn create_build_command(&self) -> Command {
        let mut command = CommandRunner::create_cargo_command(self.layout.get_rust_dir());
        command.env("ANDROID_NDK_HOME", self.ndk_home.get_directory());
        command.args(["ndk", "-t", Self::ANDROID_ABI]);
        command.arg("-o").arg(self.layout.get_android_jni_libs_dir());
        command.args(["build", "--release", "--lib"]);
        command
    }
}
