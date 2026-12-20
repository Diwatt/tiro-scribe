use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use tiro_dsp_xtask::command_runner::CommandRunner;
use tiro_dsp_xtask::ios_build::IosBuild;
use tiro_dsp_xtask::module_layout::ModuleLayout;

#[test]
fn creates_the_device_target_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let ios_build = IosBuild::new(layout, CommandRunner);

    let command = ios_build.create_target_command(IosBuild::DEVICE_TARGET);

    assert_eq!(command.get_program(), "cargo");
    assert_eq!(command.get_current_dir(), Some(Path::new("/tiro/modules/tiro-dsp/rust")));
    assert_eq!(
        command.get_args().collect::<Vec<_>>(),
        vec![
            OsStr::new("build"),
            OsStr::new("--release"),
            OsStr::new("--lib"),
            OsStr::new("--target"),
            OsStr::new("aarch64-apple-ios"),
        ]
    );
}

#[test]
fn creates_the_simulator_target_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let ios_build = IosBuild::new(layout, CommandRunner);

    let command = ios_build.create_target_command(IosBuild::SIMULATOR_TARGET);

    assert_eq!(
        command.get_args().collect::<Vec<_>>(),
        vec![
            OsStr::new("build"),
            OsStr::new("--release"),
            OsStr::new("--lib"),
            OsStr::new("--target"),
            OsStr::new("aarch64-apple-ios-sim"),
        ]
    );
}

#[test]
fn builds_both_the_device_and_the_simulator_targets() {
    assert_eq!(IosBuild::TARGETS, [IosBuild::DEVICE_TARGET, IosBuild::SIMULATOR_TARGET]);
}
